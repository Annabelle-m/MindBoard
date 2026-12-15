import type { Writable } from 'node:stream';
import Fastify from 'fastify';
import type { Pool } from 'pg';
import { adminRoutes } from './admin.ts';
import { authRoutes, requireUser } from './auth.ts';
import { cardRoutes } from './cards.ts';
import { categoryRoutes } from './categories.ts';
import { ApiError, handleError, serializeError } from './errors.ts';
import { generationRoutes } from './generations.ts';
import { llmKeyRoutes } from './llm-keys.ts';
import type { LlmProvider } from './llm.ts';
import { profileRoutes } from './profile.ts';

const BODY_LIMIT = 512 * 1024;

interface AppOptions {
  pool: Pool;
  jwtSecret: string;
  /** Clé maître qui chiffre les clés LLM des utilisateurs (32 octets). */
  llmEncryptionKey: Buffer;
  /** Fournisseurs LLM, dans l'ordre d'essai. Sans eux, toute génération répond 503. */
  llmProviders?: LlmProvider[];
  /** Destination des journaux. Sans elle, l'application ne journalise rien (tests). */
  logStream?: Writable;
}

/** Construit l'application sans ouvrir de port : les tests l'appellent avec app.inject(). */
export function buildApp({ pool, jwtSecret, llmEncryptionKey, llmProviders = [], logStream }: AppOptions) {
  const app = Fastify({
    bodyLimit: BODY_LIMIT,
    logger: logStream ? { stream: logStream, serializers: { err: serializeError } } : false,
    frameworkErrors: handleError,
  });

  app.setErrorHandler(handleError);
  app.setNotFoundHandler(() => {
    throw new ApiError(404, 'NOT_FOUND', 'Ressource introuvable.');
  });

  app.get('/health', async (request) => {
    try {
      await pool.query('SELECT 1');
    } catch (error) {
      request.log.error({ err: error }, 'base de données injoignable');
      throw new ApiError(503, 'DATABASE_UNAVAILABLE', 'La base de données est injoignable.');
    }
    return { status: 'ok' };
  });

  authRoutes(app, { pool, jwtSecret });

  // Toute route déclarée dans ce bloc exige un jeton valide
  app.register(async (secured) => {
    requireUser(secured, { pool, jwtSecret });
    profileRoutes(secured, { pool });
    cardRoutes(secured, { pool });
    categoryRoutes(secured, { pool });
    llmKeyRoutes(secured, { pool, encryptionKey: llmEncryptionKey });
    generationRoutes(secured, { pool, encryptionKey: llmEncryptionKey, llmProviders });
    adminRoutes(secured, { pool });
  });

  return app;
}
