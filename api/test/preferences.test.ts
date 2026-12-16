import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { createPool } from '../src/db.ts';
import { testConfig } from './helpers/db.ts';
import { createSession, type Session } from './helpers/session.ts';

// Spec : docs/specs/recommandations.md
const { database, jwtSecret, llmEncryptionKey } = testConfig();
const pool = createPool(database);
const app = buildApp({ pool, jwtSecret, llmEncryptionKey });
let ana: Session;
let tom: Session;

beforeAll(async () => {
  ana = await createSession(app, 'ana');
  tom = await createSession(app, 'tom');
});
beforeEach(() => pool.query('DELETE FROM preferences'));
afterAll(async () => {
  await app.close();
  await pool.end();
});

const add = (user: Session, name: string, frequency = 'weekly') => user.request('POST', '/preferences', { name, frequency });
const create = async (user: Session, name: string, frequency?: string) => {
  const res = await add(user, name, frequency);
  expect(res.statusCode).toBe(201);
  return res.json().preference;
};
const rows = async () => (await pool.query('SELECT * FROM preferences ORDER BY id')).rows;

describe('CA-1 : ajouter un centre d’intérêt', () => {
  it('enregistre le nom et la fréquence, puis les liste par nom', async () => {
    const sql = await create(ana, '  SQL ', 'daily');
    expect(sql).toEqual({ id: expect.any(Number), name: 'SQL', frequency: 'daily', created_at: expect.any(String) });
    const cuisine = await create(ana, 'cuisine', 'monthly');
    expect((await ana.request('GET', '/preferences')).json()).toEqual({ preferences: [cuisine, sql] });
    expect((await tom.request('GET', '/preferences')).json()).toEqual({ preferences: [] });
  });

  it.each([
    ['nom vide', { name: ' ', frequency: 'daily' }, 'name', 'too_small'],
    ['nom trop long', { name: 'x'.repeat(81), frequency: 'daily' }, 'name', 'too_big'],
    ['fréquence inconnue', { name: 'SQL', frequency: 'hourly' }, 'frequency', 'invalid_value'],
    ['fréquence absente', { name: 'SQL' }, 'frequency', 'invalid_value'],
    ['champ inconnu', { name: 'SQL', frequency: 'daily', user_id: 2 }, 'user_id', 'unknown'],
  ])('%s → 400, rien n’est écrit', async (_, body, field, issue) => {
    const res = await ana.request('POST', '/preferences', body);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details).toEqual([{ field, issue }]);
    expect(await rows()).toEqual([]);
  });
});

it('CA-2 : même nom, avec d’autres majuscules → 409 ; permis à un autre utilisateur', async () => {
  await create(ana, 'PostgreSQL');
  const res = await add(ana, 'postgresql');
  expect([res.statusCode, res.json().error.code]).toEqual([409, 'PREFERENCE_EXISTS']);
  await create(tom, 'postgresql');
  const other = await create(ana, 'Docker');
  expect((await ana.request('PATCH', `/preferences/${other.id}`, { name: 'POSTGRESQL' })).statusCode).toBe(409);
  expect((await rows()).map((r) => r.name)).toEqual(['PostgreSQL', 'postgresql', 'Docker']);
});

it('CA-3 : le onzième est refusé', async () => {
  for (let n = 1; n <= 10; n++) await create(ana, `Sujet ${n}`);
  const res = await add(ana, 'Sujet 11');
  expect([res.statusCode, res.json().error.code]).toEqual([409, 'TOO_MANY_PREFERENCES']);
  expect(await rows()).toHaveLength(10);
});

it('CA-4 : modifier ou supprimer celui d’un autre → 404, sans effet', async () => {
  const { id } = await create(ana, 'SQL');
  const before = await rows();
  expect((await tom.request('PATCH', `/preferences/${id}`, { frequency: 'daily' })).statusCode).toBe(404);
  expect((await tom.request('DELETE', `/preferences/${id}`)).statusCode).toBe(404);
  expect(await rows()).toEqual(before);
  expect((await ana.request('DELETE', `/preferences/${id}`)).statusCode).toBe(204);
  expect(await rows()).toEqual([]);
});

it('CA-5 : un nouveau nom rend le sujet à renouveler, une nouvelle fréquence non', async () => {
  const { id } = await create(ana, 'SQL');
  await pool.query('UPDATE preferences SET refreshed_at = now()');
  const res = await ana.request('PATCH', `/preferences/${id}`, { frequency: 'monthly' });
  expect(res.json().preference).toMatchObject({ name: 'SQL', frequency: 'monthly' });
  expect((await rows())[0].refreshed_at).not.toBeNull();
  await ana.request('PATCH', `/preferences/${id}`, { name: 'Docker' });
  expect((await rows())[0]).toMatchObject({ name: 'Docker', frequency: 'monthly', refreshed_at: null });
  expect((await ana.request('PATCH', `/preferences/${id}`, {})).statusCode).toBe(400);
});
