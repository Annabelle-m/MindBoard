import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { isViolation } from './db.ts';
import { ApiError } from './errors.ts';
import { idParams, parse, text } from './validation.ts';

const DEFAULT_COLOR = '#6b7280';

/** Catégorie telle que l'API la renvoie. */
interface Category {
  id: number;
  name: string;
  color: string;
  card_count: number;
  created_at: Date;
}
// Le nombre de cartes est compté à chaque lecture : une colonne à tenir à jour pourrait devenir fausse
const CATEGORY_COLUMNS = `id, name, color, created_at,
  (SELECT count(*) FROM cards WHERE cards.category_id = categories.id) AS card_count`;

const name = text(50);
const color = z.string().regex(/^#[0-9a-f]{6}$/i).toLowerCase();

const createBody = z.strictObject({ name, color: color.default(DEFAULT_COLOR) });
const updateBody = z.strictObject({ name: name.optional(), color: color.optional() });

const categoryNotFound = () => new ApiError(404, 'NOT_FOUND', 'Catégorie introuvable.');

/** Routes des catégories, à déclarer dans le bloc protégé. Chaque requête SQL est filtrée par user_id. */
export function categoryRoutes(app: FastifyInstance, { pool }: { pool: Pool }) {
  app.get('/categories', async (request) => {
    const { rows } = await pool.query<Category>(
      `SELECT ${CATEGORY_COLUMNS} FROM categories WHERE user_id = $1 ORDER BY name`, [request.user.id]);
    return { categories: rows };
  });

  app.post('/categories', async (request, reply) => {
    const body = parse(createBody, request.body);
    try {
      const { rows } = await pool.query<Category>(
        `INSERT INTO categories (user_id, name, color) VALUES ($1, $2, $3) RETURNING ${CATEGORY_COLUMNS}`,
        [request.user.id, body.name, body.color]);
      return reply.status(201).send({ category: rows[0] });
    } catch (error) {
      throw refuseDuplicateName(error);
    }
  });

  app.patch('/categories/:id', async (request) => {
    const { id } = parse(idParams, request.params);
    const body = parse(updateBody, request.body);
    if (Object.keys(body).length === 0) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Aucun champ à modifier.');
    }
    try {
      // COALESCE garde la valeur actuelle des champs absents
      const { rows } = await pool.query<Category>(
        `UPDATE categories SET name = COALESCE($3, name), color = COALESCE($4, color)
         WHERE id = $1 AND user_id = $2 RETURNING ${CATEGORY_COLUMNS}`,
        [id, request.user.id, body.name, body.color]);
      if (!rows[0]) throw categoryNotFound();
      return { category: rows[0] };
    } catch (error) {
      throw refuseDuplicateName(error);
    }
  });

  // PostgreSQL déclasse lui-même les cartes : ON DELETE SET NULL (category_id)
  app.delete('/categories/:id', async (request, reply) => {
    const { id } = parse(idParams, request.params);
    const { rowCount } = await pool.query('DELETE FROM categories WHERE id = $1 AND user_id = $2', [id, request.user.id]);
    if (rowCount === 0) throw categoryNotFound();
    return reply.status(204).send();
  });
}

/** L'unicité du nom par utilisateur est garantie par PostgreSQL. */
function refuseDuplicateName(error: unknown) {
  return isViolation(error, 'categories_user_name_key')
    ? new ApiError(409, 'CATEGORY_EXISTS', 'Vous avez déjà une catégorie avec ce nom.')
    : error;
}
