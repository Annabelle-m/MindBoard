import { existsSync, readFileSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { LlmProvider } from './llm.ts';

const port = z.coerce.number().int().min(1).max(65535);

const envSchema = z.object({
  API_PORT: port.default(3000),
  // Si l'hébergeur impose son port par PORT, il est prioritaire sur API_PORT
  PORT: port.optional(),
  // 127.0.0.1 en local ; 0.0.0.0 chez l'hébergeur, pour être joignable depuis son proxy
  API_HOST: z.string().min(1).default('127.0.0.1'),
  POSTGRES_HOST: z.string().min(1).default('127.0.0.1'),
  POSTGRES_PORT: port.default(5432),
  POSTGRES_DB: z.string().min(1),
  API_DB_USER: z.string().min(1),
  API_DB_PASSWORD: z.string().min(1),
  // Base hébergée : « system » (Neon) ou chemin du certificat racine du serveur. Vide en local avec Docker.
  POSTGRES_SSL_CA: z.string().optional(),
  JWT_SECRET: z.string().min(32),
  // Limites de l'API publique (B-15)
  MAX_USERS: z.coerce.number().int().min(1).default(50),
  MAX_DAILY_GENERATIONS: z.coerce.number().int().min(1).default(10),
  // 32 octets en base64, soit 43 caractères et un « = »
  LLM_KEY_ENCRYPTION_KEY: z.string().regex(/^[A-Za-z0-9+/]{43}=$/).transform((key) => Buffer.from(key, 'base64')),
});

/** Fournisseurs gratuits, dans l'ordre du relais (docs/config/llm.md). */
const RELAY = ['gemini', 'openrouter', 'groq'] as const;
const CONTENT_BUDGET = 40_000;
/** L'offre gratuite de Groq refuse les demandes de plus de 8 000 jetons par minute, réponse comprise. */
const GROQ_CONTENT_BUDGET = 20_000;

/** Charge le .env de la racine du dépôt. Les variables déjà définies gardent leur valeur. */
export function loadRootEnv(): void {
  const path = fileURLToPath(new URL('../../.env', import.meta.url));
  if (existsSync(path)) loadEnvFile(path);
}

/**
 * Options SSL de pg : connexion chiffrée et certificat du serveur vérifié (nom d'hôte compris)
 * quand POSTGRES_SSL_CA est défini, sans SSL sinon (PostgreSQL local de Docker).
 * « system » : autorités publiques fournies avec Node, sans fichier (Neon, depuis n'importe quelle machine).
 */
export function readSslOptions(caPath: string | undefined) {
  if (!caPath) return {};
  if (caPath === 'system') return { ssl: { rejectUnauthorized: true } };
  try {
    return { ssl: { ca: readFileSync(caPath, 'utf8'), rejectUnauthorized: true } };
  } catch {
    throw new Error('Configuration invalide. Variables absentes ou incorrectes dans .env : POSTGRES_SSL_CA (fichier illisible)');
  }
}

/** Valide la configuration. L'erreur nomme les variables en cause, jamais leur valeur. */
export function loadConfig(env: NodeJS.ProcessEnv) {
  // Un fournisseur sans clé est ignoré. Avec une clé, son adresse et son modèle deviennent obligatoires.
  const relay = RELAY.filter((name) => env[`${name.toUpperCase()}_API_KEY`]);
  const providerSchema = z.object(Object.fromEntries(relay.flatMap((name) => [
    [`${name.toUpperCase()}_BASE_URL`, z.url({ protocol: /^https?$/ })],
    [`${name.toUpperCase()}_MODEL`, z.string().min(1)],
  ])));

  const result = envSchema.safeParse(env);
  const providers = providerSchema.safeParse(env);
  if (!result.success || !providers.success) {
    const issues = [...(result.error?.issues ?? []), ...(providers.error?.issues ?? [])];
    const names = [...new Set(issues.map((issue) => issue.path.join('.')))];
    throw new Error(`Configuration invalide. Variables absentes ou incorrectes dans .env : ${names.join(', ')}`);
  }
  const { data } = result;
  return {
    host: data.API_HOST,
    port: data.PORT ?? data.API_PORT,
    jwtSecret: data.JWT_SECRET,
    llmEncryptionKey: data.LLM_KEY_ENCRYPTION_KEY,
    limits: { maxUsers: data.MAX_USERS, dailyGenerations: data.MAX_DAILY_GENERATIONS },
    llmProviders: relay.map((name): LlmProvider => ({
      name,
      baseUrl: env[`${name.toUpperCase()}_BASE_URL`]!,
      model: env[`${name.toUpperCase()}_MODEL`]!,
      apiKey: env[`${name.toUpperCase()}_API_KEY`]!,
      contentBudget: name === 'groq' ? GROQ_CONTENT_BUDGET : CONTENT_BUDGET,
      // Sans cette option, les modèles gratuits « réfléchissent » au-delà du délai de 30 secondes
      ...(name === 'openrouter' && { extraBody: { reasoning: { enabled: false } } }),
    })),
    database: {
      host: data.POSTGRES_HOST,
      port: data.POSTGRES_PORT,
      database: data.POSTGRES_DB,
      user: data.API_DB_USER,
      password: data.API_DB_PASSWORD,
      ...readSslOptions(data.POSTGRES_SSL_CA),
    },
  };
}

export type Config = ReturnType<typeof loadConfig>;
