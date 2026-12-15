import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const port = z.coerce.number().int().min(1).max(65535);

const envSchema = z.object({
  API_PORT: port.default(3000),
  POSTGRES_HOST: z.string().min(1).default('127.0.0.1'),
  POSTGRES_PORT: port.default(5432),
  POSTGRES_DB: z.string().min(1),
  API_DB_USER: z.string().min(1),
  API_DB_PASSWORD: z.string().min(1),
  JWT_SECRET: z.string().min(32),
});

/** Charge le .env de la racine du dépôt. Les variables déjà définies gardent leur valeur. */
export function loadRootEnv(): void {
  const path = fileURLToPath(new URL('../../.env', import.meta.url));
  if (existsSync(path)) loadEnvFile(path);
}

/** Valide la configuration. L'erreur nomme les variables en cause, jamais leur valeur. */
export function loadConfig(env: NodeJS.ProcessEnv) {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))];
    throw new Error(`Configuration invalide. Variables absentes ou incorrectes dans .env : ${names.join(', ')}`);
  }
  const { data } = result;
  return {
    port: data.API_PORT,
    jwtSecret: data.JWT_SECRET,
    database: {
      host: data.POSTGRES_HOST,
      port: data.POSTGRES_PORT,
      database: data.POSTGRES_DB,
      user: data.API_DB_USER,
      password: data.API_DB_PASSWORD,
    },
  };
}

export type Config = ReturnType<typeof loadConfig>;
