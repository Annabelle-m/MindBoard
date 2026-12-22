import type { Writable } from 'node:stream';
import Fastify from 'fastify';
import type { Pool } from 'pg';
import { adminRoutes } from './admin.ts';
import { authRoutes, requireUser } from './auth.ts';
import { cardRoutes } from './cards.ts';
import { categoryRoutes } from './categories.ts';
import { courseRoutes } from './courses.ts';
import { ApiError, handleError, serializeError } from './errors.ts';
import { exerciseRoutes } from './exercises.ts';
import { generationRoutes } from './generations.ts';
import { llmKeyRoutes } from './llm-keys.ts';
import type { Limits } from './limits.ts';
import type { LlmProvider } from './llm.ts';
import { preferenceRoutes } from './preferences.ts';
import { profileRoutes } from './profile.ts';
import { recoveryCodeRoute, recoveryRoutes } from './recovery.ts';
import { recommendationRoutes } from './recommendations.ts';
import { PUBLIC_SEARCH, type SearchConfig } from './search.ts';
import { linkIsGone as pageIsGone, type FeedOptions } from './feeds.ts';
import { subscriptionRoutes } from './subscriptions.ts';

const BODY_LIMIT = 512 * 1024;

interface AppOptions {
  pool: Pool;
  jwtSecret: string;
  /** Clé maître qui chiffre les clés LLM des utilisateurs (32 octets). */
  llmEncryptionKey: Buffer;
  /** Fournisseurs LLM, dans l'ordre d'essai. Sans eux, toute génération répond 503. */
  llmProviders?: LlmProvider[];
  /** Nombre de comptes et de générations par jour. Sans elles, rien n'est limité (tests). */
  limits?: Limits;
  /** Recherches publiques des recommandations. Les tests les remplacent par un faux serveur. */
  search?: SearchConfig;
  /** Vrai si une page recommandée n'existe plus. Les tests n'appellent aucun site. */
  linkIsGone?: (url: string) => Promise<boolean>;
  /** Lecture des flux de Mes Favoris. Les tests autorisent leur faux site local. */
  feeds?: FeedOptions;
  /** Destination des journaux. Sans elle, l'application ne journalise rien (tests). */
  logStream?: Writable;
}

/** Construit l'application sans ouvrir de port : les tests l'appellent avec app.inject(). */
export function buildApp({ pool, jwtSecret, llmEncryptionKey, llmProviders = [], limits = {}, search = PUBLIC_SEARCH, linkIsGone = pageIsGone, feeds = {}, logStream }: AppOptions) {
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

  authRoutes(app, { pool, jwtSecret, maxUsers: limits.maxUsers });
  recoveryRoutes(app, { pool });

  // Toute route déclarée dans ce bloc exige un jeton valide
  app.register(async (secured) => {
    requireUser(secured, { pool, jwtSecret });
    profileRoutes(secured, { pool });
    recoveryCodeRoute(secured, { pool });
    cardRoutes(secured, { pool });
    categoryRoutes(secured, { pool });
    llmKeyRoutes(secured, { pool, encryptionKey: llmEncryptionKey });
    generationRoutes(secured, { pool, encryptionKey: llmEncryptionKey, llmProviders, dailyLimit: limits.dailyGenerations });
    courseRoutes(secured, { pool });
    exerciseRoutes(secured, { pool, encryptionKey: llmEncryptionKey, llmProviders });
    preferenceRoutes(secured, { pool });
    recommendationRoutes(secured, { pool, encryptionKey: llmEncryptionKey, llmProviders, search, linkIsGone });
    subscriptionRoutes(secured, { pool, feeds });
    adminRoutes(secured, { pool });
  });

  return app;
}
