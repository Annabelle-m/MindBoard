import { buildApp } from './app.ts';
import { loadConfig, loadRootEnv } from './config.ts';
import { createPool } from './db.ts';

/** Assemble la configuration, la base et l'application. Commun à server.ts (local) et à api/index.ts (Vercel). */
export function createRuntime() {
  loadRootEnv();
  const config = loadConfig(process.env);
  const pool = createPool(config.database);
  const app = buildApp({
    pool,
    jwtSecret: config.jwtSecret,
    llmEncryptionKey: config.llmEncryptionKey,
    llmProviders: config.llmProviders,
    limits: config.limits,
    logStream: process.stdout,
  });
  return { config, pool, app };
}
