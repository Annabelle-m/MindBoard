import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { ApiError } from './errors.ts';
import type { GenerationKind } from './llm.ts';
import type { Language } from './languages.ts';
import { idParams, parse } from './validation.ts';

const RECENT = 6;
const progressBody = z.strictObject({ read: z.int().min(0).max(100) });

/**
 * Progression d'un cours (ligne p de course_progress) : moitié part lue, moitié exercices auxquels on a répondu (CA-1).
 * Calculée à chaque lecture depuis les réponses. Sans exercices, NULLIF donne NULL et leur moitié vaut 0.
 */
const PROGRESS = `floor((p.progress + COALESCE((
  SELECT 100.0 * count(*) FILTER (WHERE EXISTS (SELECT 1 FROM exercise_attempts AS a WHERE a.exercise_id = e.id)) / NULLIF(count(*), 0)
  FROM exercises AS e WHERE e.generation_id = p.generation_id), 0)) / 2)::int`;

/** Cours de l'utilisateur. 404 s'il est absent ou à un autre ; 409 pour un résumé, qui ne se suit pas. */
export async function requireCourse(pool: Pool, userId: number, generationId: number): Promise<{ title: string; language: Language }> {
  const { rows: [generation] } = await pool.query<{ kind: GenerationKind; title: string; language: Language }>(
    'SELECT kind, title, language FROM generations WHERE id = $1 AND user_id = $2', [generationId, userId]);
  if (!generation) throw new ApiError(404, 'NOT_FOUND', 'Résumé ou cours introuvable.');
  if (generation.kind !== 'course') throw new ApiError(409, 'NOT_A_COURSE', 'Un résumé n’a ni progression ni exercices.');
  return generation;
}

/** Progression de lecture et cours récents (A-12), à déclarer dans le bloc protégé. */
export function courseRoutes(app: FastifyInstance, { pool }: { pool: Pool }) {
  app.put('/generations/:id/progress', async (request) => {
    const { id } = parse(idParams, request.params);
    const { read } = parse(progressBody, request.body);
    await requireCourse(pool, request.user.id, id);
    // GREATEST : deux onglets ou une relecture depuis le début ne font pas reculer la part lue (CA-20)
    await pool.query(
      `INSERT INTO course_progress (generation_id, user_id, progress) VALUES ($1, $2, $3)
       ON CONFLICT (generation_id) DO UPDATE
         SET progress = GREATEST(course_progress.progress, EXCLUDED.progress), viewed_at = now()`, [id, request.user.id, read]);
    const { rows } = await pool.query<{ progress: number }>(
      `SELECT ${PROGRESS} AS progress FROM course_progress AS p WHERE p.generation_id = $1 AND p.user_id = $2`, [id, request.user.id]);
    return { progress: rows[0]!.progress };
  });

  app.get('/courses/recent', async (request) => {
    const { rows } = await pool.query(
      `SELECT g.id, g.title, g.language, ${PROGRESS} AS progress, p.viewed_at,
         (SELECT json_build_object('title', c.title, 'url', c.url)
          FROM generation_sources AS s JOIN cards AS c ON c.id = s.card_id
          WHERE s.generation_id = g.id ORDER BY s.position LIMIT 1) AS source
       FROM course_progress AS p JOIN generations AS g ON g.id = p.generation_id
       WHERE p.user_id = $1 ORDER BY p.viewed_at DESC, g.id DESC LIMIT $2`, [request.user.id, RECENT]);
    return { courses: rows };
  });
}
