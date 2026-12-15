import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { createPool } from '../src/db.ts';
import { testConfig } from './helpers/db.ts';

const { database, jwtSecret, llmEncryptionKey } = testConfig();
const pool = createPool(database);
const app = buildApp({ pool, jwtSecret, llmEncryptionKey });
// Routes propres aux tests
app.post('/test/echo', async () => ({ ok: true }));
app.get('/test/sql-error', async () => {
  await pool.query("INSERT INTO users (first_name, last_name, email, password_hash) VALUES ('', 'X', 'x@exemple.fr', 'h')");
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

const error = (code: string) => ({ error: { code, message: expect.any(String) } });
const json = { 'content-type': 'application/json' };
const LIMIT = 512 * 1024;
/** Corps JSON valide d'exactement `size` octets. */
const bodyOf = (size: number) => JSON.stringify({ a: 'x'.repeat(size - '{"a":""}'.length) });

describe('format unique des erreurs', () => {
  it('CA-4 : route inconnue → 404', async () => {
    const res = await app.inject({ method: 'GET', url: '/inconnue' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual(error('NOT_FOUND'));
  });

  it('CA-4 : URL mal formée → 400', async () => {
    const res = await app.inject({ method: 'GET', url: '/%zz' });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual(error('VALIDATION_ERROR'));
  });

  it('CA-5 : un corps de 512 Ko passe, un octet de plus → 413', async () => {
    const accepted = await app.inject({ method: 'POST', url: '/test/echo', headers: json, payload: bodyOf(LIMIT) });
    expect(accepted.statusCode).toBe(200);
    const refused = await app.inject({ method: 'POST', url: '/test/echo', headers: json, payload: bodyOf(LIMIT + 1) });
    expect(refused.statusCode).toBe(413);
    expect(refused.json()).toEqual(error('PAYLOAD_TOO_LARGE'));
  });

  it.each([
    ['JSON mal formé', 'application/json', '{"a":'],
    ['corps vide', 'application/json', ''],
    ['type non pris en charge', 'application/xml', '<a/>'],
  ])('CA-5 : %s → 400', async (_name, contentType, payload) => {
    const res = await app.inject({ method: 'POST', url: '/test/echo', headers: { 'content-type': contentType }, payload });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual(error('VALIDATION_ERROR'));
  });

  it('CA-6 : refus de PostgreSQL → 500 sans détail interne', async () => {
    const res = await app.inject({ method: 'GET', url: '/test/sql-error' });
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual(error('INTERNAL_ERROR'));
    expect(res.body).not.toMatch(/users|constraint|violates|stack/i);
  });
});
