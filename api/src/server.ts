import { buildApp } from './app.ts';
import { loadConfig, loadRootEnv, type Config } from './config.ts';
import { createPool } from './db.ts';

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
  logStream: process.stdout,
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await app.close();
    await pool.end();
  });
}

// 127.0.0.1 par défaut (cette machine seulement) ; API_HOST=0.0.0.0 chez l'hébergeur
await app.listen({ host: config.host, port: config.port });
