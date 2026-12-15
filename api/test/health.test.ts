import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { createPool } from '../src/db.ts';
import { asOwner, testConfig } from './helpers/db.ts';

const { database, jwtSecret, llmEncryptionKey } = testConfig();
const pool = createPool(database);
const app = buildApp({ pool, jwtSecret, llmEncryptionKey });

afterAll(async () => {
  await app.close();
  await pool.end();
});

describe('GET /health', () => {
  it('CA-2 : 200 quand la base répond', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
  });

  it('CA-2 : la connexion utilise veille_api', async () => {
    const { rows } = await pool.query('SELECT current_user AS role');
    expect(rows).toEqual([{ role: 'veille_api' }]);
  });

  it('CA-3 : 503 quand la base est injoignable', async () => {
    const deadPool = createPool({ ...database, port: 1 });
    const deadApp = buildApp({ pool: deadPool, jwtSecret, llmEncryptionKey });
    const res = await deadApp.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ error: { code: 'DATABASE_UNAVAILABLE', message: expect.any(String) } });
    await deadApp.close();
    await deadPool.end();
  });

  it('CA-9 : survit à une coupure des connexions par PostgreSQL', async () => {
    await pool.query('SELECT 1');
    expect(pool.idleCount).toBeGreaterThan(0);
    const cut = new Promise((resolve) => pool.once('error', resolve));
    await asOwner((client) => client.query(
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename = 'veille_api' AND datname = current_database()",
    ));
    await cut;
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
  });
});
