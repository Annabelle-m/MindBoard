import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { isViolation } from './db.ts';
import { ApiError } from './errors.ts';
import { idParams, parse, text } from './validation.ts';

const MAX_PREFERENCES = 10;

/** Centre d'intérêt tel que l'API le renvoie. */
interface Preference {
  id: number;
  name: string;
  frequency: 'daily' | 'weekly' | 'monthly';
  created_at: Date;
}
const PREFERENCE_COLUMNS = 'id, name, frequency, created_at';

const name = text(80);
const frequency = z.enum(['daily', 'weekly', 'monthly']);
const createBody = z.strictObject({ name, frequency });
const updateBody = z.strictObject({ name: name.optional(), frequency: frequency.optional() });

const preferenceNotFound = () => new ApiError(404, 'NOT_FOUND', 'Centre d’intérêt introuvable.');

/** Centres d'intérêt du profil, à déclarer dans le bloc protégé. Chaque requête SQL est filtrée par user_id. */
export function preferenceRoutes(app: FastifyInstance, { pool }: { pool: Pool }) {
  app.get('/preferences', async (request) => {
    const { rows } = await pool.query<Preference>(
      `SELECT ${PREFERENCE_COLUMNS} FROM preferences WHERE user_id = $1 ORDER BY lower(name)`, [request.user.id]);
    return { preferences: rows };
  });

  app.post('/preferences', async (request, reply) => {
    const body = parse(createBody, request.body);
    try {
      const { rows } = await pool.query<Preference>(
        `INSERT INTO preferences (user_id, name, frequency)
         SELECT $1, $2, $3 WHERE (SELECT count(*) FROM preferences WHERE user_id = $1) < $4
         RETURNING ${PREFERENCE_COLUMNS}`,
        [request.user.id, body.name, body.frequency, MAX_PREFERENCES]);
      if (!rows[0]) throw new ApiError(409, 'TOO_MANY_PREFERENCES', `Vous avez déjà ${MAX_PREFERENCES} centres d’intérêt.`);
      return reply.status(201).send({ preference: rows[0] });
    } catch (error) {
      throw refuseDuplicateName(error);
    }
  });

  app.patch('/preferences/:id', async (request) => {
    const { id } = parse(idParams, request.params);
    const body = parse(updateBody, request.body);
    if (Object.keys(body).length === 0) throw new ApiError(400, 'VALIDATION_ERROR', 'Aucun champ à modifier.');
    try {
      // Un nouveau nom est un nouveau sujet : il est à renouveler tout de suite (CA-5)
      const { rows } = await pool.query<Preference>(
        `UPDATE preferences SET name = COALESCE($3, name), frequency = COALESCE($4, frequency),
           refreshed_at = CASE WHEN $3 <> name THEN NULL ELSE refreshed_at END
         WHERE id = $1 AND user_id = $2 RETURNING ${PREFERENCE_COLUMNS}`,
        [id, request.user.id, body.name, body.frequency]);
      if (!rows[0]) throw preferenceNotFound();
      return { preference: rows[0] };
    } catch (error) {
      throw refuseDuplicateName(error);
    }
  });

  // PostgreSQL supprime lui-même ses recommandations (ON DELETE CASCADE)
  app.delete('/preferences/:id', async (request, reply) => {
    const { id } = parse(idParams, request.params);
    const { rowCount } = await pool.query('DELETE FROM preferences WHERE id = $1 AND user_id = $2', [id, request.user.id]);
    if (rowCount === 0) throw preferenceNotFound();
    return reply.status(204).send();
  });
}

/** L'unicité du nom, sans tenir compte des majuscules, est garantie par PostgreSQL (CA-2). */
function refuseDuplicateName(error: unknown) {
  return isViolation(error, 'preferences_user_name_key')
    ? new ApiError(409, 'PREFERENCE_EXISTS', 'Vous avez déjà ce centre d’intérêt.')
    : error;
}
