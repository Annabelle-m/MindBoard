import { afterAll, describe, expect, it } from 'vitest';
import { createPool } from '../src/db.ts';
import { resetTestDatabase, testConfig } from './helpers/db.ts';

const pool = createPool(testConfig().database);
afterAll(() => pool.end());

const count = async (table: 'users' | 'blocked_domains') =>
  (await pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;

describe('CA-8 : base de test', () => {
  it('est distincte de la base de développement', async () => {
    const { rows } = await pool.query('SELECT current_database() AS name');
    expect(rows[0].name).toBe(process.env.POSTGRES_TEST_DB);
    expect(rows[0].name).not.toBe(process.env.POSTGRES_DB);
  });

  it('est vidée, sauf les domaines bloqués', async () => {
    const blocked = await count('blocked_domains');
    expect(blocked).toBeGreaterThan(0);
    await pool.query("INSERT INTO users (first_name, last_name, email, password_hash) VALUES ('A', 'B', 'a@exemple.fr', 'h')");
    expect(await count('users')).toBe(1);
    await resetTestDatabase();
    expect(await count('users')).toBe(0);
    expect(await count('blocked_domains')).toBe(blocked);
  });

  it('refuse de vider la base de développement', async () => {
    await expect(resetTestDatabase({ POSTGRES_DB: 'mindboard', POSTGRES_TEST_DB: 'mindboard' })).rejects.toThrow(/refusé/);
  });
});
