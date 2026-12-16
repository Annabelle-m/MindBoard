// Mot de passe oublié (spec docs/specs/auth.md#mot-de-passe-oublié, tâche A-11).
// Pas de service d'e-mail : l'utilisateur prouve son identité avec le code de récupération reçu à l'inscription.
import argon2 from 'argon2';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { emailField } from './auth.ts';
import { ApiError } from './errors.ts';
import { parse } from './validation.ts';
import { requirePassword } from './profile.ts';
import { ALPHABET, CODE_LENGTH, hashRecoveryCode, newRecoveryCode, normalize } from './recovery-code.ts';

const codeField = z.string().max(64).transform(normalize).pipe(z.string().regex(new RegExp(`^[${ALPHABET}]{${CODE_LENGTH}}$`)));
const resetBody = z.strictObject({
  email: emailField,
  recovery_code: codeField,
  new_password: z.string().min(8).max(128),
});
const regenerateBody = z.strictObject({ password: z.string().min(1).max(128) });

interface RecoveryOptions {
  pool: Pool;
}

/** Route publique : réinitialisation du mot de passe avec le code. */
export function recoveryRoutes(app: FastifyInstance, { pool }: RecoveryOptions) {
  // Vérifié quand le compte est inconnu ou sans code : la réponse prend le même temps (CA-28)
  const unknownCodeHash = argon2.hash('code inexistant');

  app.post('/auth/reset-password', async (request) => {
    const body = parse(resetBody, request.body);
    const { rows } = await pool.query<{ id: number; recovery_code_hash: string | null }>(
      'SELECT id, recovery_code_hash FROM users WHERE email = $1', [body.email]);
    const found = rows[0];
    const codeMatches = await argon2.verify(found?.recovery_code_hash ?? (await unknownCodeHash), body.recovery_code);
    if (!found?.recovery_code_hash || !codeMatches) throw invalidCode();

    const recoveryCode = newRecoveryCode();
    // Le code consommé est remplacé dans le même UPDATE que le mot de passe. La condition sur l'ancien hash
    // fait échouer la seconde de deux réinitialisations simultanées avec le même code (CA-27).
    const { rowCount } = await pool.query(
      'UPDATE users SET password_hash = $2, recovery_code_hash = $3 WHERE id = $1 AND recovery_code_hash = $4',
      [found.id, await argon2.hash(body.new_password), await hashRecoveryCode(recoveryCode), found.recovery_code_hash],
    );
    if (rowCount === 0) throw invalidCode();
    return { recovery_code: recoveryCode };
  });
}

/** Route du compte connecté, à déclarer dans le bloc protégé : nouveau code, l'ancien ne vaut plus rien (CA-30). */
export function recoveryCodeRoute(app: FastifyInstance, { pool }: RecoveryOptions) {
  app.post('/me/recovery-code', async (request, reply) => {
    const { password } = parse(regenerateBody, request.body);
    await requirePassword(pool, request.user.id, password);
    const recoveryCode = newRecoveryCode();
    await pool.query('UPDATE users SET recovery_code_hash = $2 WHERE id = $1', [request.user.id, await hashRecoveryCode(recoveryCode)]);
    return reply.status(201).send({ recovery_code: recoveryCode });
  });
}

const invalidCode = () => new ApiError(401, 'INVALID_RECOVERY_CODE', 'Email ou code de récupération incorrect.');
