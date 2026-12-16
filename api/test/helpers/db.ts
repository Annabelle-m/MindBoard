import pg from 'pg';
import { loadConfig, loadRootEnv, type Config } from '../../src/config.ts';

loadRootEnv();

export const TEST_JWT_SECRET = 'secret-reserve-aux-tests-automatises';
const TEST_LLM_ENCRYPTION_KEY = Buffer.alloc(32, 'cle-maitre-de-test').toString('base64');

/**
 * Configuration de l'API (compte veille_api), dirigée vers la base de test.
 * Les clés LLM sont vidées : aucun test ne peut appeler un vrai fournisseur (génération CA-14).
 */
export function testConfig(): Config {
  return loadConfig({
    ...process.env, GROQ_API_KEY: '', OPENROUTER_API_KEY: '', GEMINI_API_KEY: '', YOUTUBE_API_KEY: '',
    POSTGRES_DB: process.env.POSTGRES_TEST_DB, JWT_SECRET: TEST_JWT_SECRET, LLM_KEY_ENCRYPTION_KEY: TEST_LLM_ENCRYPTION_KEY,
  });
}

/** Exécute une fonction avec le rôle propriétaire, sur la base de test. */
export async function asOwner<T>(run: (client: pg.Client) => Promise<T>): Promise<T> {
  const { database } = testConfig();
  const client = new pg.Client({
    host: database.host,
    port: database.port,
    database: database.database,
    user: process.env.POSTGRES_USER,
    password: process.env.POSTGRES_PASSWORD,
    ssl: database.ssl,
  });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

/** Vide la base de test. Tout dépend de users, sauf blocked_domains, qui garde ses données initiales. */
export async function resetTestDatabase(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  if (!env.POSTGRES_TEST_DB || env.POSTGRES_TEST_DB === env.POSTGRES_DB) {
    throw new Error('POSTGRES_TEST_DB doit être défini et différent de POSTGRES_DB : vidage refusé.');
  }
  await asOwner((client) => client.query('TRUNCATE users RESTART IDENTITY CASCADE'));
}
