import type { FastifyInstance } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { isViolation } from './db.ts';
import { ApiError } from './errors.ts';
import { discoverFeed, domainBlocked, fetchPublic, ITEMS_PER_FEED, parseFeed, type FeedItem, type FeedOptions } from './feeds.ts';
import { idParams, parse, pathId } from './validation.ts';

// Routes de Mes Favoris (spec docs/specs/favoris.md). Chaque requête SQL est filtrée par user_id.

const MAX_SUBSCRIPTIONS = 20;
const FEED_LIMIT = 100;
/** Abonnement à relire : jamais lu, ou lu il y a plus de 30 minutes (CA-9). */
const DUE = "(refreshed_at IS NULL OR refreshed_at < now() - interval '30 minutes')";
const SUBSCRIPTION_COLUMNS = 'id, title, feed_url, site_url, kind, refreshed_at, created_at';

const httpUrl = z.string().trim().max(2048).refine((value) => {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
}, { params: { issue: 'invalid_format' } });
const createBody = z.strictObject({ url: httpUrl });
const refreshBody = z.strictObject({ force: z.boolean().optional() });
const feedQuery = z.strictObject({ subscription: pathId.optional() });

const YOUTUBE_FEED = /^https:\/\/www\.youtube\.com\/feeds\/videos\.xml\?channel_id=UC[\w-]{22}$/;
const subscriptionNotFound = () => new ApiError(404, 'NOT_FOUND', 'Abonnement introuvable.');

/** Contenu relu d'un abonnement, à écrire dans la transaction. */
export interface Refreshed {
  id: number;
  title: string;
  siteUrl: string | null;
  items: FeedItem[];
}

export function subscriptionRoutes(app: FastifyInstance, { pool, feeds }: { pool: Pool; feeds: FeedOptions }) {
  /** Un domaine interdit bloque aussi ses sous-domaines (CA-5). */
  async function blockedFilter(): Promise<(url: string) => boolean> {
    const { rows } = await pool.query<{ domain: string }>('SELECT domain FROM blocked_domains');
    return (url) => {
      const host = new URL(url).hostname.toLowerCase().replace(/\.+$/, '');
      return rows.some(({ domain }) => host === domain || host.endsWith(`.${domain}`));
    };
  }

  app.get('/subscriptions', async (request) => {
    const { rows } = await pool.query(
      `SELECT ${SUBSCRIPTION_COLUMNS} FROM subscriptions WHERE user_id = $1 ORDER BY lower(title), id`, [request.user.id]);
    return { subscriptions: rows };
  });

  app.post('/subscriptions', async (request, reply) => {
    const { url } = parse(createBody, request.body);
    const userId = request.user.id;
    let isBlocked = await blockedFilter();
    if (isBlocked(url)) throw domainBlocked(); // le site n'est même pas contacté
    // Lecture du flux d'abord : aucune connexion à la base n'attend le site
    const feed = await discoverFeed(url, feeds, async (link) => isBlocked(link));
    isBlocked = await blockedFilter();
    if (isBlocked(feed.feedUrl)) throw domainBlocked();

    const subscription = await transaction(pool, async (client) => {
      const { rows: [created] } = await client.query<{ id: number }>(
        `INSERT INTO subscriptions (user_id, feed_url, site_url, title, kind, refreshed_at)
         SELECT $1, $2, $3, $4, $5, now() WHERE (SELECT count(*) FROM subscriptions WHERE user_id = $1) < $6
         RETURNING ${SUBSCRIPTION_COLUMNS}`,
        [userId, feed.feedUrl, feed.siteUrl, feed.title, YOUTUBE_FEED.test(feed.feedUrl) ? 'youtube' : 'rss', MAX_SUBSCRIPTIONS]);
      if (!created) throw new ApiError(409, 'TOO_MANY_SUBSCRIPTIONS', `Vous suivez déjà ${MAX_SUBSCRIPTIONS} sources.`);
      await writeItems(client, userId, created.id, feed.items.filter((item) => !isBlocked(item.url)));
      return created;
    }).catch((error: unknown) => {
      throw isViolation(error, 'subscriptions_user_feed_key')
        ? new ApiError(409, 'SUBSCRIPTION_EXISTS', 'Vous êtes déjà abonné à cette source.')
        : error;
    });
    return reply.status(201).send({ subscription });
  });

  app.delete('/subscriptions/:id', async (request, reply) => {
    const { id } = parse(idParams, request.params);
    const { rowCount } = await pool.query('DELETE FROM subscriptions WHERE id = $1 AND user_id = $2', [id, request.user.id]);
    if (rowCount === 0) throw subscriptionNotFound();
    return reply.status(204).send();
  });

  app.get('/feed', async (request) => {
    const { subscription } = parse(feedQuery, request.query);
    if (subscription !== undefined) {
      const { rowCount } = await pool.query('SELECT 1 FROM subscriptions WHERE id = $1 AND user_id = $2', [subscription, request.user.id]);
      if (rowCount === 0) throw subscriptionNotFound();
    }
    return readFeed(pool, request.user.id, subscription);
  });

  /** Caché plutôt qu'effacé : le flux le contient encore, un rafraîchissement le recréerait (CA-15). */
  app.delete('/feed/:id', async (request, reply) => {
    const { id } = parse(idParams, request.params);
    const { rowCount } = await pool.query('UPDATE feed_items SET dismissed = true WHERE id = $1 AND user_id = $2', [id, request.user.id]);
    if (rowCount === 0) throw new ApiError(404, 'NOT_FOUND', 'Élément introuvable.');
    return reply.status(204).send();
  });

  app.post('/subscriptions/refresh', async (request) => {
    const { force = false } = parse(refreshBody, request.body ?? {});
    const userId = request.user.id;
    const { rows: due } = await pool.query<{ id: number; feed_url: string }>(
      `SELECT id, feed_url FROM subscriptions WHERE user_id = $1 AND ($2 OR ${DUE}) ORDER BY id`, [userId, force]);
    const isBlocked = await blockedFilter();

    // Tous les flux sont lus avant la transaction ; une panne n'empêche pas les autres (CA-10)
    const read = await Promise.all(due.map(async ({ id, feed_url }): Promise<Refreshed | null> => {
      try {
        const answer = await fetchPublic(feed_url, feeds);
        const feed = parseFeed(answer.text, answer.url);
        if (!feed) return null;
        return { id, title: feed.title, siteUrl: feed.siteUrl, items: feed.items.filter((item) => !isBlocked(item.url)) };
      } catch (error) {
        request.log.warn({ subscription: id, reason: error instanceof ApiError ? error.code : (error as Error).name }, 'échec de lecture d’un flux');
        return null;
      }
    }));
    const done = read.filter((entry) => entry !== null);
    await saveRefresh(pool, userId, done);
    const failed = due.filter(({ id }) => !done.some((entry) => entry.id === id)).map(({ id }) => id);
    return { ...await readFeed(pool, userId), failed };
  });
}

async function readFeed(pool: Pool, userId: number, subscription?: number) {
  const { rows: items } = await pool.query(
    `SELECT f.id, f.subscription_id, s.title AS source, f.url, f.title, f.kind, f.published_at,
       EXISTS (SELECT 1 FROM cards AS c WHERE c.user_id = f.user_id AND c.url = f.url) AS saved
     FROM feed_items AS f JOIN subscriptions AS s ON s.id = f.subscription_id AND s.user_id = f.user_id
     WHERE f.user_id = $1 AND NOT f.dismissed AND ($2::bigint IS NULL OR f.subscription_id = $2)
     ORDER BY f.published_at DESC, f.id DESC LIMIT $3`, [userId, subscription ?? null, FEED_LIMIT]);
  const { rows: [counts] } = await pool.query<{ due: number }>(
    `SELECT count(*)::int AS due FROM subscriptions WHERE user_id = $1 AND ${DUE}`, [userId]);
  return { items, due: counts!.due };
}

/** Écrit les flux relus dans une seule transaction : nouveaux éléments, date de lecture, purge. Tout ou rien (CA-9). */
export async function saveRefresh(pool: Pool, userId: number, refreshed: Refreshed[]): Promise<void> {
  if (refreshed.length === 0) return;
  await transaction(pool, async (client) => {
    for (const { id, title, siteUrl, items } of refreshed) {
      // Aucune ligne : abonnement supprimé pendant la lecture
      const { rowCount } = await client.query(
        'UPDATE subscriptions SET title = $3, site_url = $4, refreshed_at = now() WHERE id = $1 AND user_id = $2',
        [id, userId, title, siteUrl]);
      if (rowCount) await writeItems(client, userId, id, items);
    }
  });
}

/** Ajoute les éléments (un lien déjà connu n'est pas répété), puis ne garde que les plus récents. */
async function writeItems(client: PoolClient, userId: number, subscriptionId: number, items: FeedItem[]): Promise<void> {
  await client.query(
    `INSERT INTO feed_items (user_id, subscription_id, url, title, kind, published_at)
     SELECT $1, $2, * FROM unnest($3::text[], $4::text[], $5::text[], $6::timestamptz[])
     ON CONFLICT ON CONSTRAINT feed_items_subscription_url_key DO NOTHING`,
    [userId, subscriptionId, items.map((i) => i.url), items.map((i) => i.title), items.map((i) => i.kind), items.map((i) => i.publishedAt)]);
  await client.query(
    `DELETE FROM feed_items WHERE subscription_id = $1 AND user_id = $2 AND id NOT IN (
       SELECT id FROM feed_items WHERE subscription_id = $1 AND user_id = $2 ORDER BY published_at DESC, id DESC LIMIT $3)`,
    [subscriptionId, userId, ITEMS_PER_FEED]);
}

async function transaction<T>(pool: Pool, run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query('BEGIN');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    // Si même ROLLBACK échoue, la connexion est perdue : le pool doit la jeter
    await client.query('ROLLBACK').catch((rollbackError: Error) => { broken = rollbackError; });
    throw error;
  } finally {
    client.release(broken);
  }
}
