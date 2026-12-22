import { createHash } from 'node:crypto';
import argon2 from 'argon2';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { jwtVerify, SignJWT } from 'jose';
import type { Pool } from 'pg';
import { z } from 'zod';
import { isViolation } from './db.ts';
import { hashRecoveryCode, newRecoveryCode } from './recovery-code.ts';
import { ApiError } from './errors.ts';
import { registrationClosed } from './limits.ts';
import { parse, text } from './validation.ts';

const ALGORITHM = 'HS256';
/** 30 jours sans utiliser MindBoard (CA-36). */
const TOKEN_LIFETIME_SECONDS = 30 * 24 * 60 * 60;
/** Un jeton plus ancien est remplacé à la première requête : la session se prolonge tant qu'on s'en sert. */
const RENEW_AFTER_SECONDS = 24 * 60 * 60;
const TOKEN_HEADER = 'x-session-token';

/** Utilisateur tel que l'API le renvoie : jamais de password_hash. */
export interface User {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  created_at: Date;
  is_admin: boolean;
  /** Le compte a un code de récupération. Le code et son hash ne sont jamais renvoyés. */
  has_recovery_code: boolean;
}
export const USER_COLUMNS = 'id, first_name, last_name, email, created_at, is_admin, recovery_code_hash IS NOT NULL AS has_recovery_code';

declare module 'fastify' {
  interface FastifyRequest {
    /** Utilisateur authentifié. Défini seulement sur les routes protégées par requireUser. */
    user: User;
    /** Joint un nouveau jeton à la réponse, dans l'en-tête X-Session-Token. */
    renewSession: (passwordHash: string) => Promise<void>;
  }
}

/** Email normalisé : `Ana@X.fr` et `ana@x.fr` désignent le même compte. */
export const emailField = z.email().max(254).toLowerCase();
const registerBody = z.strictObject({
  first_name: text(100),
  last_name: text(100),
  email: emailField,
  password: z.string().min(8).max(128),
});
const loginBody = z.strictObject({ email: emailField, password: z.string().min(1).max(128) });

interface AuthOptions {
  pool: Pool;
  jwtSecret: string;
}

/** Routes publiques : inscription et connexion. */
export function authRoutes(app: FastifyInstance, { pool, jwtSecret, maxUsers }: AuthOptions & { maxUsers?: number }) {
  const key = new TextEncoder().encode(jwtSecret);
  // Vérifié quand l'email est inconnu, pour que la réponse prenne le même temps que pour un compte existant
  const unknownUserHash = argon2.hash('compte inexistant');

  app.post('/auth/register', async (request, reply) => {
    const body = parse(registerBody, request.body);
    // Contrôlé avant le hachage, qui coûte du calcul. Deux inscriptions simultanées à la dernière place peuvent passer (CA-39)
    if (maxUsers !== undefined) {
      const { rows } = await pool.query<{ full: boolean }>('SELECT count(*) >= $1 AS full FROM users', [maxUsers]);
      if (rows[0]!.full) throw registrationClosed();
    }
    const passwordHash = await argon2.hash(body.password); // argon2id, sel aléatoire inclus
    // Code de récupération (mot de passe oublié) : renvoyé cette fois seulement, seul son hash est conservé
    const recoveryCode = newRecoveryCode();
    try {
      const { rows } = await pool.query<User>(
        `INSERT INTO users (first_name, last_name, email, password_hash, recovery_code_hash)
         VALUES ($1, $2, $3, $4, $5) RETURNING ${USER_COLUMNS}`,
        [body.first_name, body.last_name, body.email, passwordHash, await hashRecoveryCode(recoveryCode)],
      );
      return reply.status(201).send({ user: rows[0], recovery_code: recoveryCode });
    } catch (error) {
      // L'unicité est garantie par PostgreSQL, y compris pour deux inscriptions simultanées
      if (isViolation(error, 'users_email_key')) {
        throw new ApiError(409, 'EMAIL_TAKEN', 'Un compte existe déjà avec cet email.');
      }
      throw error;
    }
  });

  app.post('/auth/login', async (request) => {
    const body = parse(loginBody, request.body);
    const { rows } = await pool.query<User & { password_hash: string }>(
      `SELECT ${USER_COLUMNS}, password_hash FROM users WHERE email = $1`,
      [body.email],
    );
    const found = rows[0];
    const passwordMatches = await argon2.verify(found?.password_hash ?? (await unknownUserHash), body.password);
    if (!found || !passwordMatches) {
      throw new ApiError(401, 'UNAUTHORIZED', 'Email ou mot de passe incorrect.');
    }

    const { password_hash, ...user } = found;
    return { ...await issueToken(user.id, password_hash, key), user };
  });
}

async function issueToken(userId: number, passwordHash: string, key: Uint8Array) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const expiresAt = issuedAt + TOKEN_LIFETIME_SECONDS;
  const token = await new SignJWT({ pwd: passwordMark(passwordHash) })
    .setProtectedHeader({ alg: ALGORITHM })
    .setSubject(String(userId))
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAt)
    .sign(key);
  return { token, expires_at: new Date(expiresAt * 1000) };
}

/**
 * Marque du mot de passe en cours, portée par le jeton : changer de mot de passe ferme toutes les sessions (CA-37),
 * sans table de sessions. C'est un extrait du hash du hash : il ne dit rien du mot de passe.
 */
const passwordMark = (passwordHash: string) => createHash('sha256').update(passwordHash).digest('base64url').slice(0, 16);

/** Protège toutes les routes déclarées dans `app` : 401 sans jeton valide, sinon request.user est défini. */
export function requireUser(app: FastifyInstance, { pool, jwtSecret }: AuthOptions) {
  const key = new TextEncoder().encode(jwtSecret);

  // onRequest s'exécute avant la lecture du corps : rien n'est traité pour un inconnu
  app.addHook('onRequest', async (request, reply) => {
    const { sub, pwd, iat } = await readToken(request, key);
    const { rows } = await pool.query<User & { password_hash: string }>(`SELECT ${USER_COLUMNS}, password_hash FROM users WHERE id = $1`, [sub]);
    if (!rows[0]) throw unauthorized();
    const { password_hash, ...user } = rows[0];
    if (pwd !== passwordMark(password_hash)) throw unauthorized();
    request.user = user;
    request.renewSession = async (passwordHash) => {
      void reply.header(TOKEN_HEADER, (await issueToken(user.id, passwordHash, key)).token).header('cache-control', 'no-store');
    };
    if (Date.now() / 1000 - iat > RENEW_AFTER_SECONDS) await request.renewSession(password_hash);
  });
}

async function readToken(request: FastifyRequest, key: Uint8Array): Promise<{ sub: string; iat: number; pwd: unknown }> {
  const token = /^Bearer (\S+)$/i.exec(request.headers.authorization ?? '')?.[1];
  if (!token) throw unauthorized();
  try {
    // L'algorithme est imposé : celui annoncé par le jeton n'est pas digne de confiance
    const { payload } = await jwtVerify(token, key, { algorithms: [ALGORITHM], requiredClaims: ['sub', 'iat', 'exp'] });
    return { sub: payload.sub!, iat: payload.iat!, pwd: payload.pwd };
  } catch {
    throw unauthorized();
  }
}

const unauthorized = () => new ApiError(401, 'UNAUTHORIZED', 'Connexion requise : jeton absent, invalide ou expiré.');
