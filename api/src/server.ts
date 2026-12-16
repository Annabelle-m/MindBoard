import { buildApp } from './app.ts';
import { loadConfig, loadRootEnv, type Config } from './config.ts';
import { createPool } from './db.ts';
import { PUBLIC_SEARCH } from './search.ts';

function readConfig(): Config {
  try {
    loadRootEnv();
    return loadConfig(process.env);
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}

const config = readConfig();
const pool = createPool(config.database);
const app = buildApp({
  pool,
  jwtSecret: config.jwtSecret,
  llmEncryptionKey: config.llmEncryptionKey,
  llmProviders: config.llmProviders,
  search: { ...PUBLIC_SEARCH, youtubeApiKey: config.youtubeApiKey },
  logStream: process.stdout,
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await app.close();
    await pool.end();
  });
}

// Accessible depuis cette machine seulement
await app.listen({ host: '127.0.0.1', port: config.port });
