import type { Pool } from 'pg';
import { ApiError } from './errors.ts';

/** Limites de la mise en ligne publique (B-15). Une limite absente ne s'applique pas. */
export interface Limits {
  /** Nombre de comptes, tous confondus. */
  maxUsers?: number;
  /** Résumés et cours par compte et par jour. */
  dailyGenerations?: number;
}

/** Le jour change à minuit, heure de Paris. */
const TODAY = `(now() AT TIME ZONE 'Europe/Paris')::date`;

export const registrationClosed = () =>
  new ApiError(403, 'REGISTRATION_CLOSED', 'Les inscriptions sont complètes pour le moment.');

/**
 * Compte une génération avant l'appel au LLM, en une seule écriture : des demandes simultanées ne dépassent pas la limite.
 * Le compteur est à part des générations, pour qu'en supprimer une ne redonne pas d'essai.
 * Renvoie la fonction qui annule ce décompte, si le LLM échoue.
 */
export async function countGeneration(pool: Pool, userId: number, limit: number): Promise<() => Promise<void>> {
  const { rows: [counted] } = await pool.query<{ day: string }>(
    `INSERT INTO generation_usage AS usage (user_id, day, used) VALUES ($1, ${TODAY}, 1)
     ON CONFLICT (user_id) DO UPDATE
       SET day = excluded.day, used = CASE WHEN usage.day = excluded.day THEN usage.used + 1 ELSE 1 END
       WHERE usage.day <> excluded.day OR usage.used < $2
     RETURNING day::text`,
    [userId, limit]);
  if (!counted) {
    throw new ApiError(429, 'DAILY_LIMIT_REACHED', `Vous avez atteint la limite de ${limit} résumés et cours par jour. Réessayez demain.`);
  }
  return async () => {
    await pool.query('UPDATE generation_usage SET used = used - 1 WHERE user_id = $1 AND day = $2::date AND used > 0', [userId, counted.day]);
  };
}
