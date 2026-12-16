import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { ApiError } from './errors.ts';
import type { LlmProvider } from './llm.ts';
import { idParams, parse, text } from './validation.ts';

const CIPHER = 'aes-256-gcm';
const IV_BYTES = 12;
const CONTENT_BUDGET = 40_000;

/** Clé telle que l'API la renvoie : seuls les 4 derniers caractères sont visibles. */
interface LlmKey {
  id: number;
  base_url: string;
  model: string;
  key_last4: string;
  active: boolean;
  updated_at: Date;
}
const LLM_KEY_COLUMNS = 'id, base_url, model, key_last4, is_active AS active, updated_at';

/** Clé chiffrée, telle qu'elle est enregistrée. */
interface EncryptedKey {
  key_ciphertext: Buffer;
  key_iv: Buffer;
  key_tag: Buffer;
}

const keyBody = z.strictObject({
  // Ni « @ », ni « ? », ni « # » : cette adresse est affichée, elle ne doit pas pouvoir contenir de secret
  base_url: z.url().max(500).regex(/^https:\/\/[\w.~:/%-]+$/).transform((url) => url.replace(/\/+$/, '')),
  model: text(200),
  // La clé part dans un en-tête HTTP : caractères ASCII visibles uniquement
  api_key: z.string().trim().min(8).max(500).regex(/^[!-~]*$/),
});

const updateBody = z.strictObject({ active: z.boolean() });

/** Clés par utilisateur (CA-17). */
const MAX_KEYS = 5;

const keyNotFound = () => new ApiError(404, 'NOT_FOUND', 'Clé LLM introuvable.');

interface LlmKeyOptions {
  pool: Pool;
  /** Clé maître de 32 octets (LLM_KEY_ENCRYPTION_KEY). */
  encryptionKey: Buffer;
}

/** Routes des clés LLM personnelles, à déclarer dans le bloc protégé. Chaque requête SQL est filtrée par user_id. */
export function llmKeyRoutes(app: FastifyInstance, { pool, encryptionKey }: LlmKeyOptions) {
  app.get('/me/llm-keys', async (request) => {
    const { rows } = await pool.query<LlmKey>(
      `SELECT ${LLM_KEY_COLUMNS} FROM user_llm_keys WHERE user_id = $1 ORDER BY id`, [request.user.id]);
    return { llm_keys: rows };
  });

  app.post('/me/llm-keys', async (request, reply) => {
    const body = parse(keyBody, request.body);
    const encrypted = encrypt(body.api_key, encryptionKey);
    const key = await changeKeys(pool, request.user.id, async (client) => {
      const { rows: [count] } = await client.query<{ keys: number }>('SELECT count(*)::int AS keys FROM user_llm_keys WHERE user_id = $1', [request.user.id]);
      if (count!.keys >= MAX_KEYS) throw new ApiError(409, 'TOO_MANY_KEYS', `Vous avez déjà ${MAX_KEYS} clés : supprimez-en une.`);
      await deactivate(client, request.user.id);
      const { rows } = await client.query<LlmKey>(
        `INSERT INTO user_llm_keys (user_id, is_active, base_url, model, key_ciphertext, key_iv, key_tag, key_last4)
         VALUES ($1, true, $2, $3, $4, $5, $6, $7) RETURNING ${LLM_KEY_COLUMNS}`,
        [request.user.id, body.base_url, body.model,
          encrypted.key_ciphertext, encrypted.key_iv, encrypted.key_tag, body.api_key.slice(-4)]);
      return rows[0];
    });
    return reply.status(201).send({ llm_key: key });
  });

  app.patch('/me/llm-keys/:id', async (request) => {
    const { id } = parse(idParams, request.params);
    const { active } = parse(updateBody, request.body);
    const key = await changeKeys(pool, request.user.id, async (client) => {
      if (active) await deactivate(client, request.user.id);
      const { rows } = await client.query<LlmKey>(
        `UPDATE user_llm_keys SET is_active = $3 WHERE id = $1 AND user_id = $2 RETURNING ${LLM_KEY_COLUMNS}`, [id, request.user.id, active]);
      if (!rows[0]) throw keyNotFound(); // l'ancienne clé active le reste
      return rows[0];
    });
    return { llm_key: key };
  });

  app.delete('/me/llm-keys/:id', async (request, reply) => {
    const { id } = parse(idParams, request.params);
    const { rowCount } = await pool.query('DELETE FROM user_llm_keys WHERE id = $1 AND user_id = $2', [id, request.user.id]);
    if (rowCount === 0) throw keyNotFound();
    return reply.status(204).send();
  });
}

const deactivate = (client: PoolClient, userId: number) =>
  client.query('UPDATE user_llm_keys SET is_active = false WHERE user_id = $1 AND is_active', [userId]);

/** Une seule transaction (CA-14). L'utilisateur est verrouillé : deux changements simultanés passent l'un après l'autre. */
async function changeKeys<T>(pool: Pool, userId: number, change: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query('BEGIN');
    await client.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
    const result = await change(client);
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

/**
 * Fournisseur personnel de l'utilisateur, à essayer avant le relais gratuit. Liste vide s'il n'a pas de clé active,
 * ou si elle est indéchiffrable : une clé inutilisable ne doit pas empêcher de générer.
 */
export async function loadUserProvider(
  { pool, encryptionKey }: LlmKeyOptions, userId: number, log: FastifyBaseLogger,
): Promise<LlmProvider[]> {
  const { rows: [row] } = await pool.query<Pick<LlmKey, 'base_url' | 'model'> & EncryptedKey>(
    'SELECT base_url, model, key_ciphertext, key_iv, key_tag FROM user_llm_keys WHERE user_id = $1 AND is_active', [userId]);
  if (!row) return [];
  try {
    const apiKey = decrypt(row, encryptionKey);
    return [{ name: 'user', baseUrl: row.base_url, model: row.model, apiKey, contentBudget: CONTENT_BUDGET }];
  } catch {
    log.warn({ userId }, 'clé LLM indéchiffrable : clé maître changée ou ligne altérée');
    return [];
  }
}

/** Chiffre avec un IV neuf : réutiliser un IV avec la même clé maître casserait la protection d'AES-GCM. */
function encrypt(plain: string, encryptionKey: Buffer): EncryptedKey {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(CIPHER, encryptionKey, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return { key_ciphertext: ciphertext, key_iv: iv, key_tag: cipher.getAuthTag() };
}

/** Lève une erreur si la clé maître n'est pas la bonne ou si la donnée a été modifiée : c'est le rôle du tag. */
function decrypt(encrypted: EncryptedKey, encryptionKey: Buffer): string {
  const decipher = createDecipheriv(CIPHER, encryptionKey, encrypted.key_iv);
  decipher.setAuthTag(encrypted.key_tag);
  return Buffer.concat([decipher.update(encrypted.key_ciphertext), decipher.final()]).toString('utf8');
}
