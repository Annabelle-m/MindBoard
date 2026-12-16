import argon2 from 'argon2';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { emailField, USER_COLUMNS, type User } from './auth.ts';
import { isViolation } from './db.ts';
import { ApiError } from './errors.ts';
import { LANGUAGES, readLanguage } from './languages.ts';
import { parse, text } from './validation.ts';

const updateBody = z.strictObject({
  first_name: text(100).optional(),
  last_name: text(100).optional(),
  email: emailField.optional(),
  new_password: z.string().min(8).max(128).optional(),
  current_password: z.string().min(1).max(128).optional(),
}).superRefine((body, context) => {
  // Changer l'email ou le mot de passe est ce qui permettrait de prendre un compte : le mot de passe actuel est exigé
  if ((body.email !== undefined || body.new_password !== undefined) && body.current_password === undefined) {
    context.addIssue({ code: 'custom', path: ['current_password'], params: { issue: 'required' } });
  }
});
const languageBody = z.strictObject({ language: z.enum(LANGUAGES) });
const deleteBody = z.strictObject({ password: z.string().min(1).max(128) });

interface ProfileOptions {
  pool: Pool;
}

/** Routes du compte connecté, à déclarer dans le bloc protégé. Aucun identifiant en paramètre : seul le compte du jeton est concerné. */
export function profileRoutes(app: FastifyInstance, { pool }: ProfileOptions) {
  app.get('/me', async (request) => ({ user: request.user }));

  app.patch('/me', async (request) => {
    const { current_password: currentPassword, new_password: newPassword, ...fields } = parse(updateBody, request.body);
    if (Object.keys(fields).length === 0 && newPassword === undefined) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Aucun champ à modifier.');
    }
    if (currentPassword !== undefined) await requirePassword(pool, request.user.id, currentPassword);

    const newHash = newPassword && await argon2.hash(newPassword);
    try {
      // COALESCE garde la valeur actuelle des champs absents
      const { rows } = await pool.query<User>(
        `UPDATE users SET
           first_name = COALESCE($2, first_name),
           last_name = COALESCE($3, last_name),
           email = COALESCE($4, email),
           password_hash = COALESCE($5, password_hash)
         WHERE id = $1 RETURNING ${USER_COLUMNS}`,
        [request.user.id, fields.first_name, fields.last_name, fields.email, newHash],
      );
      // Les autres appareils sont déconnectés ; celui-ci reçoit un nouveau jeton (auth CA-37)
      if (newHash) await request.renewSession(newHash);
      return { user: rows[0] };
    } catch (error) {
      // L'unicité est garantie par PostgreSQL, y compris pour deux modifications simultanées
      throw isViolation(error, 'users_email_key') ? new ApiError(409, 'EMAIL_TAKEN', 'Un compte existe déjà avec cet email.') : error;
    }
  });

  app.get('/me/language', async (request) => ({ language: await readLanguage(pool, request.user.id) }));

  app.put('/me/language', async (request) => {
    const { language } = parse(languageBody, request.body);
    await pool.query('UPDATE users SET language = $2 WHERE id = $1', [request.user.id, language]);
    return { language };
  });

  // PostgreSQL supprime lui-même tout le reste (ON DELETE CASCADE) : un seul DELETE, donc tout ou rien
  app.delete('/me', async (request, reply) => {
    const { password } = parse(deleteBody, request.body);
    await requirePassword(pool, request.user.id, password);
    await pool.query('DELETE FROM users WHERE id = $1', [request.user.id]);
    return reply.status(204).send();
  });
}

/** Un jeton volé ne suffit pas pour prendre ou détruire un compte : le mot de passe est redemandé. */
export async function requirePassword(pool: Pool, userId: number, password: string) {
  const { rows } = await pool.query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [userId]);
  if (!rows[0] || !(await argon2.verify(rows[0].password_hash, password))) {
    throw new ApiError(403, 'WRONG_PASSWORD', 'Mot de passe actuel incorrect.');
  }
}
