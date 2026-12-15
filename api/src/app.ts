import type { Writable } from 'node:stream';
import Fastify from 'fastify';
import type { Pool } from 'pg';
import { ApiError, handleError, serializeError } from './errors.ts';

const BODY_LIMIT = 256 * 1024;

interface AppOptions {
  pool: Pool;
  /** Destination des journaux. Sans elle, l'application ne journalise rien (tests). */
  logStream?: Writable;
}

/** Construit l'application sans ouvrir de port : les tests l'appellent avec app.inject(). */
export function buildApp({ pool, logStream }: AppOptions) {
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

  return app;
}
