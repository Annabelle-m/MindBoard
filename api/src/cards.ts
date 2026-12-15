import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { isViolation } from './db.ts';
import { ApiError } from './errors.ts';
import { id, idParams, parse, pathId, text } from './validation.ts';

const MAX_CONTENT = 100_000;
const MAX_URL = 2048;

/** Carte telle que l'API la renvoie dans une liste. */
interface Card {
  id: number;
  url: string;
  domain: string;
  title: string;
  kind: string;
  category_id: number | null;
  pos_x: number;
  pos_y: number;
  created_at: Date;
}
const CARD_COLUMNS = 'id, url, domain, title, kind, category_id, pos_x, pos_y, created_at';

/**
 * Normalise une URL avant le contrôle des doublons : fragment retiré, domaine en minuscules (fait
 * par URL) et sans point final, car « linkedin.com. » désigne le même site que « linkedin.com ».
 */
const pageUrl = z.string().transform((value, context) => {
  const refuse = (issue: 'invalid_format' | 'too_big') => {
    context.addIssue({ code: 'custom', params: { issue } });
    return z.NEVER;
  };
  if (!URL.canParse(value)) return refuse('invalid_format');
  const url = new URL(value);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return refuse('invalid_format');
  url.hash = '';
  url.hostname = url.hostname.replace(/\.+$/, '');
  if (!/^[a-z0-9.-]+$/.test(url.hostname)) return refuse('invalid_format');
  // Mesurée après normalisation : l'encodage des accents allonge l'URL
  if (url.href.length > MAX_URL) return refuse('too_big');
  return { href: url.href, domain: url.hostname };
});

const title = text(300);
const kind = z.enum(['article', 'documentation', 'video', 'post']);
const position = z.int().min(0).max(100_000);

const content = z.string().min(1).regex(/^[^\u0000]*$/);

function refuseLongContent(value: string): void {
  if (value.length > MAX_CONTENT) {
    throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Le contenu de la page dépasse 100 000 caractères.');
  }
}

const createBody = z.strictObject({
  url: pageUrl,
  title,
  kind,
  // La longueur maximale est contrôlée à part : elle donne un 413 et non un 400
  content,
  category_id: id.nullable().default(null),
  pos_x: position.optional(),
  pos_y: position.optional(),
});

const updateBody = z.strictObject({
  title: title.optional(),
  kind: kind.optional(),
  category_id: id.nullable().optional(),
  pos_x: position.optional(),
  pos_y: position.optional(),
});

/**
 * Première place du whiteboard qui ne recouvre aucune carte de l'utilisateur ($1). Places numérotées ligne par ligne,
 * 4 par ligne, tous les 264 × 240 pixels : une carte (240 × 216, .card de l'extension) et 24 pixels d'écart.
 */
const FREE_PLACE = `free_place AS (
  SELECT place.x, place.y
  FROM generate_series(0, 1663) AS n, LATERAL (SELECT n % 4 * 264 AS x, n / 4 * 240 AS y) AS place
  WHERE NOT EXISTS (
    SELECT 1 FROM cards WHERE user_id = $1 AND abs(pos_x - place.x) < 250 AND abs(pos_y - place.y) < 226)
  ORDER BY n LIMIT 1)`;

const contentBody = z.strictObject({ content });

const listQuery = z.strictObject({ category_id: z.union([z.literal('none'), pathId]).optional() });

const cardNotFound = () => new ApiError(404, 'NOT_FOUND', 'Carte introuvable.');

/** Routes des cartes, à déclarer dans le bloc protégé. Chaque requête SQL est filtrée par user_id. */
export function cardRoutes(app: FastifyInstance, { pool }: { pool: Pool }) {
  app.get('/cards', async (request) => {
    const { category_id: filter } = parse(listQuery, request.query);
    const { rows } = await pool.query<Card>(
      `SELECT ${CARD_COLUMNS} FROM cards
       WHERE user_id = $1
         AND ($2::bigint IS NULL OR category_id = $2)
         AND (NOT $3::boolean OR category_id IS NULL)
       ORDER BY created_at, id`,
      [request.user.id, typeof filter === 'number' ? filter : null, filter === 'none'],
    );
    return { cards: rows };
  });

  app.post('/cards', async (request, reply) => {
    const body = parse(createBody, request.body);
    refuseLongContent(body.content);
    await refuseBlockedDomain(body.url.domain);

    // Sans position, la carte prend la première place libre (CA-16). Une position partielle est complétée par 0.
    const placed = body.pos_x !== undefined || body.pos_y !== undefined;
    try {
      const { rows } = await pool.query<Card & { content: string }>(
        `WITH ${FREE_PLACE}
         INSERT INTO cards (user_id, url, domain, title, kind, content, category_id, pos_x, pos_y)
         VALUES ($1, $2, $3, $4, $5, $6, $7,
           COALESCE($8, (SELECT x FROM free_place), 0), COALESCE($9, (SELECT y FROM free_place), 0))
         RETURNING ${CARD_COLUMNS}, content`,
        [request.user.id, body.url.href, body.url.domain, body.title, body.kind, body.content,
          body.category_id, placed ? body.pos_x ?? 0 : null, placed ? body.pos_y ?? 0 : null],
      );
      return reply.status(201).send({ card: rows[0] });
    } catch (error) {
      if (isViolation(error, 'cards_user_url_key')) {
        const { rows } = await pool.query<{ id: number }>(
          'SELECT id FROM cards WHERE user_id = $1 AND url = $2', [request.user.id, body.url.href]);
        throw new ApiError(409, 'CARD_EXISTS', 'Cette page est déjà enregistrée.', { card_id: rows[0]?.id });
      }
      throw refuseForeignCategory(error);
    }
  });

  app.get('/cards/:id', async (request) => {
    const { id: cardId } = parse(idParams, request.params);
    const { rows } = await pool.query<Card & { content: string }>(
      `SELECT ${CARD_COLUMNS}, content FROM cards WHERE id = $1 AND user_id = $2`, [cardId, request.user.id]);
    if (!rows[0]) throw cardNotFound();
    return { card: rows[0] };
  });

  app.patch('/cards/:id', async (request) => {
    const { id: cardId } = parse(idParams, request.params);
    const body = parse(updateBody, request.body);
    if (Object.keys(body).length === 0) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Aucun champ à modifier.');
    }
    try {
      // COALESCE garde la valeur actuelle des champs absents. category_id a besoin de son propre
      // indicateur, car null y est une valeur voulue : « déclasser la carte ».
      const { rows } = await pool.query<Card>(
        `UPDATE cards SET
           title = COALESCE($3, title),
           kind  = COALESCE($4, kind),
           pos_x = COALESCE($5, pos_x),
           pos_y = COALESCE($6, pos_y),
           category_id = CASE WHEN $7::boolean THEN $8::bigint ELSE category_id END
         WHERE id = $1 AND user_id = $2 RETURNING ${CARD_COLUMNS}`,
        [cardId, request.user.id, body.title, body.kind, body.pos_x, body.pos_y,
          body.category_id !== undefined, body.category_id],
      );
      if (!rows[0]) throw cardNotFound();
      return { card: rows[0] };
    } catch (error) {
      throw refuseForeignCategory(error);
    }
  });

  // À part de PATCH : le contenu ne change que pour compléter une carte, par exemple avec la transcription d'une vidéo
  app.put('/cards/:id/content', async (request, reply) => {
    const { id: cardId } = parse(idParams, request.params);
    const body = parse(contentBody, request.body);
    refuseLongContent(body.content);
    const { rowCount } = await pool.query(
      'UPDATE cards SET content = $3 WHERE id = $1 AND user_id = $2', [cardId, request.user.id, body.content]);
    if (rowCount === 0) throw cardNotFound();
    return reply.status(204).send();
  });

  app.delete('/cards/:id', async (request, reply) => {
    const { id: cardId } = parse(idParams, request.params);
    const { rowCount } = await pool.query('DELETE FROM cards WHERE id = $1 AND user_id = $2', [cardId, request.user.id]);
    if (rowCount === 0) throw cardNotFound();
    return reply.status(204).send();
  });

  /** Un domaine interdit bloque aussi ses sous-domaines : fr.linkedin.com, mais pas notlinkedin.com. */
  async function refuseBlockedDomain(domain: string) {
    const { rowCount } = await pool.query(
      "SELECT 1 FROM blocked_domains WHERE $1 = domain OR $1 LIKE '%.' || domain", [domain]);
    if (rowCount) throw new ApiError(422, 'DOMAIN_BLOCKED', 'Ce site n’autorise pas la réutilisation de son contenu.');
  }
}

/** La clé étrangère (category_id, user_id) refuse une catégorie absente ou d'un autre utilisateur. */
function refuseForeignCategory(error: unknown) {
  return isViolation(error, 'cards_category_fk') ? new ApiError(404, 'NOT_FOUND', 'Catégorie introuvable.') : error;
}
