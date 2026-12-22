import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { createPool } from '../src/db.ts';
import { asOwner, resetTestDatabase, testConfig } from './helpers/db.ts';
import { startFakeLlm } from './helpers/fake-llm.ts';
import { createSession, type Session } from './helpers/session.ts';

const { database, jwtSecret, llmEncryptionKey } = testConfig();
const llm = await startFakeLlm();
const pool = createPool(database);
const app = buildApp({ pool, jwtSecret, llmEncryptionKey, llmProviders: [llm.provider('gemini')], limits: { maxUsers: 2, dailyGenerations: 3 } });
const summary = JSON.stringify({ title: 'Résumé', sections: ['A', 'B', 'C'].map((title) => ({ title, content: `Contenu ${title}` })) });

beforeEach(async () => {
  await resetTestDatabase();
  llm.reset();
  llm.replies.gemini = { text: summary };
});
afterAll(async () => {
  await app.close();
  await pool.end();
  await llm.close();
});

const register = (name: string) => app.inject({
  method: 'POST', url: '/auth/register', payload: { first_name: name, last_name: 'Test', email: `${name}@exemple.fr`, password: 'mot-de-passe' },
});
const createCard = async (user: Session): Promise<number> => (await user.request('POST', '/cards', {
  url: 'https://exemple.fr/a', title: 'Titre', kind: 'article', content: 'Contenu',
})).json().card.id;
const generate = (user: Session, card: number) => user.request('POST', '/generations', { kind: 'summary', card_ids: [card] });
const statuses = async (user: Session, card: number, times: number) => {
  const list: number[] = [];
  for (let i = 0; i < times; i++) list.push((await generate(user, card)).statusCode);
  return list;
};

describe('Nombre de comptes (auth CA-39)', () => {
  it('refuse le compte de trop sans rien écrire, garde la connexion, et rouvre après une suppression', async () => {
    const ana = await createSession(app, 'ana');
    expect((await register('tom')).statusCode).toBe(201);
    const refused = await register('zoe');
    expect(refused.statusCode).toBe(403);
    expect(refused.json().error.code).toBe('REGISTRATION_CLOSED');
    expect((await pool.query('SELECT count(*)::int AS n FROM users')).rows[0].n).toBe(2);
    expect((await createSession(app, 'ana')).id).toBe(ana.id); // connexion toujours possible
    expect((await ana.request('DELETE', '/me', { password: 'mot-de-passe' })).statusCode).toBe(204);
    expect((await register('zoe')).statusCode).toBe(201);
  });
});

describe('Résumés et cours par jour (génération CA-40, CA-41)', () => {
  it('refuse au-delà de la limite sans appeler le LLM ; chaque compte a son compteur', async () => {
    const [ana, tom] = [await createSession(app, 'ana'), await createSession(app, 'tom')];
    const card = await createCard(ana);
    expect(await statuses(ana, card, 3)).toEqual([201, 201, 201]);
    const calls = llm.requests.length;
    const refused = await generate(ana, card);
    expect(refused.statusCode).toBe(429);
    expect(refused.json().error).toMatchObject({ code: 'DAILY_LIMIT_REACHED', message: expect.stringContaining('3 résumés') });
    expect(llm.requests.length).toBe(calls);
    expect((await generate(tom, await createCard(tom))).statusCode).toBe(201);
  });

  it('des demandes simultanées ne dépassent pas la limite', async () => {
    const ana = await createSession(app, 'ana');
    const card = await createCard(ana);
    const codes = (await Promise.all(Array.from({ length: 8 }, () => generate(ana, card)))).map((r) => r.statusCode);
    expect(codes.filter((c) => c === 201)).toHaveLength(3);
    expect(codes.filter((c) => c === 429)).toHaveLength(5);
  });

  it('supprimer un résumé ne redonne pas d’essai', async () => {
    const ana = await createSession(app, 'ana');
    const card = await createCard(ana);
    await statuses(ana, card, 3);
    for (const { id } of (await ana.request('GET', '/generations')).json().generations) await ana.request('DELETE', `/generations/${id}`);
    expect((await generate(ana, card)).statusCode).toBe(429);
  });

  it('un échec de l’IA ne compte pas', async () => {
    const ana = await createSession(app, 'ana');
    const card = await createCard(ana);
    llm.replies.gemini = { status: 500 };
    expect(await statuses(ana, card, 4)).toEqual([503, 503, 503, 503]);
    llm.replies.gemini = { text: summary };
    expect(await statuses(ana, card, 4)).toEqual([201, 201, 201, 429]);
  });

  it('le compteur repart le lendemain', async () => {
    const ana = await createSession(app, 'ana');
    const card = await createCard(ana);
    await statuses(ana, card, 3);
    await asOwner((client) => client.query('UPDATE generation_usage SET day = day - 1'));
    expect(await statuses(ana, card, 4)).toEqual([201, 201, 201, 429]);
  });

  it('un admin n’est pas limité', async () => {
    const ana = await createSession(app, 'ana');
    await asOwner((client) => client.query('UPDATE users SET is_admin = true'));
    expect(await statuses(ana, await createCard(ana), 5)).toEqual([201, 201, 201, 201, 201]);
  });
});
