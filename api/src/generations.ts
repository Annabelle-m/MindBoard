import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { isViolation } from './db.ts';
import { ApiError } from './errors.ts';
import { readLanguage, type Language } from './languages.ts';
import { countGeneration } from './limits.ts';
import { loadUserProvider } from './llm-keys.ts';
import { LENGTHS, LEVELS, generate, warnUserKeyExhausted, type Length, type Level, type Generated, type GenerationKind, type LlmProvider } from './llm.ts';
import { id, idParams, parse, pathId } from './validation.ts';

/** Génération telle que l'API la renvoie dans une liste. */
interface GenerationSummary {
  id: number;
  kind: GenerationKind;
  title: string;
  provider: LlmProvider['name'];
  model: string;
  language: Language;
  created_at: Date;
}
const GENERATION_COLUMNS = 'id, kind, title, provider, model, language, created_at';

const createBody = z.strictObject({
  kind: z.enum(['summary', 'course']),
  level: z.enum(LEVELS).optional(),
  length: z.enum(LENGTHS).optional(),
  card_ids: z.array(id).min(1).max(10).superRefine((ids, context) => {
    if (new Set(ids).size !== ids.length) context.addIssue({ code: 'custom', params: { issue: 'invalid_value' } });
  }),
}).superRefine(({ kind, length }, context) => {
  if (length && kind !== 'summary') context.addIssue({ code: 'custom', path: ['length'], params: { issue: 'invalid_value' } });
});

const LEVEL_LABELS: Record<Level, string> = { beginner: 'débutant', experienced: 'expérimenté', expert: 'expert' };

const LENGTH_LABELS: Record<Length, string> = { short: 'concis', detailed: 'détaillé' };

/** Longueur et niveau sont rappelés dans le titre, pour distinguer deux textes sur les mêmes cartes (CA-29, CA-38). */
function titleWithOptions(title: string, level: Level | undefined, length: Length | undefined): string {
  const options = [...(length ? [LENGTH_LABELS[length]] : []), ...(level ? [`niveau ${LEVEL_LABELS[level]}`] : [])];
  if (options.length === 0) return title;
  const suffix = ` (${options.join(', ')})`;
  const max = 300 - suffix.length; // limite de generations.title
  return (title.length > max ? `${title.slice(0, max - 1).toWellFormed().trimEnd()}…` : title) + suffix;
}
const listQuery = z.strictObject({ card_id: pathId.optional() });

const generationNotFound = () => new ApiError(404, 'NOT_FOUND', 'Résumé ou cours introuvable.');
const cardNotFound = () => new ApiError(404, 'NOT_FOUND', 'Une des cartes est introuvable.');

interface GenerationOptions {
  pool: Pool;
  /** Clé maître qui déchiffre la clé LLM de l'utilisateur. */
  encryptionKey: Buffer;
  /** Fournisseurs gratuits, dans l'ordre d'essai, après celui de l'utilisateur s'il en a un. */
  llmProviders: LlmProvider[];
  /** Résumés et cours par compte et par jour, sauf pour un admin. Absente : aucune limite. */
  dailyLimit?: number;
}

/** Routes des résumés et des cours, à déclarer dans le bloc protégé. Chaque requête SQL est filtrée par user_id. */
export function generationRoutes(app: FastifyInstance, { pool, encryptionKey, llmProviders, dailyLimit }: GenerationOptions) {
  app.post('/generations', async (request, reply) => {
    const { kind, level, length, card_ids: cardIds } = parse(createBody, request.body);
    const userId = request.user.id;
    const sources = await loadCards(pool, userId, cardIds);
    const userProvider = await loadUserProvider({ pool, encryptionKey }, userId, request.log);
    const language = await readLanguage(pool, userId);

    // L'appel au LLM peut durer plusieurs dizaines de secondes : il se fait avant la transaction,
    // pour ne garder ni verrou ni connexion à la base pendant l'attente.
    const uncount = dailyLimit === undefined || request.user.is_admin ? undefined : await countGeneration(pool, userId, dailyLimit);
    const generated = await generate({ kind, level, length, language, sources, providers: [...userProvider, ...llmProviders], log: request.log,
      onUserKeyExhausted: warnUserKeyExhausted(reply) }).catch(async (error: unknown) => {
      // Rien n'a été écrit pour l'utilisateur : cet essai ne compte pas
      await uncount?.().catch((err: unknown) => request.log.error({ err }, 'décompte non annulé'));
      throw error;
    });

    generated.title = titleWithOptions(generated.title, level, length);

    let generationId: number;
    try {
      generationId = await saveGeneration(pool, { userId, kind, language, cardIds, generated });
    } catch (error) {
      // Une carte a été supprimée pendant l'appel au LLM
      throw isViolation(error, 'generation_sources_card_fk') ? cardNotFound() : error;
    }
    return reply.status(201).send({ generation: await readGeneration(pool, userId, generationId) });
  });

  app.get('/generations', async (request) => {
    const { card_id: cardId } = parse(listQuery, request.query);
    const { rows } = await pool.query<GenerationSummary>(
      `SELECT ${GENERATION_COLUMNS} FROM generations
       WHERE user_id = $1
         AND ($2::bigint IS NULL OR id IN (SELECT generation_id FROM generation_sources WHERE card_id = $2))
       ORDER BY created_at DESC, id DESC`,
      [request.user.id, cardId]);
    return { generations: rows };
  });

  app.get('/generations/:id', async (request) => {
    const { id: generationId } = parse(idParams, request.params);
    return { generation: await readGeneration(pool, request.user.id, generationId) };
  });

  // PostgreSQL supprime lui-même les sources et les sections (ON DELETE CASCADE)
  app.delete('/generations/:id', async (request, reply) => {
    const { id: generationId } = parse(idParams, request.params);
    const { rowCount } = await pool.query(
      'DELETE FROM generations WHERE id = $1 AND user_id = $2', [generationId, request.user.id]);
    if (rowCount === 0) throw generationNotFound();
    return reply.status(204).send();
  });
}

/** Cartes de l'utilisateur, dans l'ordre demandé. 404 si l'une est absente ou appartient à un autre. */
async function loadCards(pool: Pool, userId: number, cardIds: number[]) {
  const { rows } = await pool.query<{ id: number; url: string; title: string; content: string }>(
    'SELECT id, url, title, content FROM cards WHERE user_id = $1 AND id = ANY($2::bigint[])', [userId, cardIds]);
  const cards = new Map(rows.map((card) => [card.id, card]));
  return cardIds.map((cardId) => {
    const card = cards.get(cardId);
    if (!card) throw cardNotFound();
    return card;
  });
}

interface SaveOptions {
  userId: number;
  kind: GenerationKind;
  language?: Language;
  cardIds: number[];
  generated: Generated;
}

/**
 * Enregistre une génération, ses sources et ses sections dans une seule transaction. Si une écriture
 * échoue, ROLLBACK annule les précédentes : il ne reste jamais de cours vide, incomplet ou sans sources.
 */
export async function saveGeneration(pool: Pool, { userId, kind, language = 'fr', cardIds, generated }: SaveOptions): Promise<number> {
  // Une transaction appartient à une connexion : toutes les requêtes passent par la même
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query('BEGIN');

    const { rows } = await client.query<{ id: number }>(
      'INSERT INTO generations (user_id, kind, title, provider, model, language) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
      [userId, kind, generated.title, generated.provider, generated.model, language]);
    const generationId = rows[0]!.id;

    for (const [position, cardId] of cardIds.entries()) {
      await client.query(
        'INSERT INTO generation_sources (generation_id, user_id, card_id, position) VALUES ($1, $2, $3, $4)',
        [generationId, userId, cardId, position]);
    }
    for (const [position, section] of generated.sections.entries()) {
      await client.query(
        'INSERT INTO sections (generation_id, position, title, content) VALUES ($1, $2, $3, $4)',
        [generationId, position, section.title, section.content]);
    }

    await client.query('COMMIT');
    return generationId;
  } catch (error) {
    // Si même ROLLBACK échoue, la connexion est perdue : PostgreSQL annule, et le pool doit la jeter
    await client.query('ROLLBACK').catch((rollbackError: Error) => { broken = rollbackError; });
    throw error;
  } finally {
    client.release(broken);
  }
}

/** Génération complète, sources et sections triées par position. */
async function readGeneration(pool: Pool, userId: number, generationId: number) {
  const { rows: [generation] } = await pool.query<GenerationSummary>(
    `SELECT ${GENERATION_COLUMNS} FROM generations WHERE id = $1 AND user_id = $2`, [generationId, userId]);
  if (!generation) throw generationNotFound();

  const { rows: sources } = await pool.query(
    `SELECT source.position, source.card_id, cards.url, cards.title
     FROM generation_sources AS source JOIN cards ON cards.id = source.card_id
     WHERE source.generation_id = $1 ORDER BY source.position`, [generationId]);
  const { rows: sections } = await pool.query(
    'SELECT position, title, content FROM sections WHERE generation_id = $1 ORDER BY position', [generationId]);
  return { ...generation, sources, sections };
}
