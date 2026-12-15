import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { ApiError } from './errors.ts';
import type { LlmProvider } from './llm.ts';
import { parse, text } from './validation.ts';

const CIPHER = 'aes-256-gcm';
const IV_BYTES = 12;
const CONTENT_BUDGET = 40_000;

/** Clé telle que l'API la renvoie : seuls les 4 derniers caractères sont visibles. */
interface LlmKey {
  base_url: string;
  model: string;
  key_last4: string;
  updated_at: Date;
}
const LLM_KEY_COLUMNS = 'base_url, model, key_last4, updated_at';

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

const keyNotFound = () => new ApiError(404, 'NOT_FOUND', 'Aucune clé LLM enregistrée.');

interface LlmKeyOptions {
  pool: Pool;
  /** Clé maître de 32 octets (LLM_KEY_ENCRYPTION_KEY). */
  encryptionKey: Buffer;
}

/** Routes de la clé LLM personnelle, à déclarer dans le bloc protégé. Chaque requête SQL est filtrée par user_id. */
export function llmKeyRoutes(app: FastifyInstance, { pool, encryptionKey }: LlmKeyOptions) {
  app.get('/me/llm-key', async (request) => {
    const { rows } = await pool.query<LlmKey>(
      `SELECT ${LLM_KEY_COLUMNS} FROM user_llm_keys WHERE user_id = $1`, [request.user.id]);
    if (!rows[0]) throw keyNotFound();
    return { llm_key: rows[0] };
  });

  app.put('/me/llm-key', async (request) => {
    const body = parse(keyBody, request.body);
    const encrypted = encrypt(body.api_key, encryptionKey);
    // user_id est la clé primaire : un second enregistrement remplace le premier
    const { rows } = await pool.query<LlmKey>(
      `INSERT INTO user_llm_keys (user_id, base_url, model, key_ciphertext, key_iv, key_tag, key_last4)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (user_id) DO UPDATE SET
         base_url = EXCLUDED.base_url, model = EXCLUDED.model, key_ciphertext = EXCLUDED.key_ciphertext,
         key_iv = EXCLUDED.key_iv, key_tag = EXCLUDED.key_tag, key_last4 = EXCLUDED.key_last4, updated_at = now()
       RETURNING ${LLM_KEY_COLUMNS}`,
      [request.user.id, body.base_url, body.model,
        encrypted.key_ciphertext, encrypted.key_iv, encrypted.key_tag, body.api_key.slice(-4)]);
    return { llm_key: rows[0] };
  });

  app.delete('/me/llm-key', async (request, reply) => {
    const { rowCount } = await pool.query('DELETE FROM user_llm_keys WHERE user_id = $1', [request.user.id]);
    if (rowCount === 0) throw keyNotFound();
    return reply.status(204).send();
  });
}

/**
 * Fournisseur personnel de l'utilisateur, à essayer avant le relais gratuit. Liste vide s'il n'a pas de clé,
 * ou si elle est indéchiffrable : une clé inutilisable ne doit pas empêcher de générer.
 */
export async function loadUserProvider(
  { pool, encryptionKey }: LlmKeyOptions, userId: number, log: FastifyBaseLogger,
): Promise<LlmProvider[]> {
  const { rows: [row] } = await pool.query<Pick<LlmKey, 'base_url' | 'model'> & EncryptedKey>(
    'SELECT base_url, model, key_ciphertext, key_iv, key_tag FROM user_llm_keys WHERE user_id = $1', [userId]);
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
