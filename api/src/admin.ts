// Espace admin (spec docs/specs/admin.md, routes /admin/* de docs/api.md).
// Exception assumée à la règle de propriété : ces routes voient tous les comptes, jamais le contenu de leurs données.
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { isViolation } from './db.ts';
import { ApiError } from './errors.ts';
import { idParams, parse, text } from './validation.ts';

/** Même format que la contrainte blocked_domains_format : vérifié ici pour répondre 400 avec le champ en cause. */
const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const domainField = z.string().trim().toLowerCase().transform((d) => d.replace(/^www\./, '')).pipe(z.string().max(253).regex(DOMAIN));
const blockedDomainBody = z.strictObject({ domain: domainField, reason: text(300) });
const domainParams = z.strictObject({ domain: z.string().toLowerCase().pipe(z.string().max(253).regex(DOMAIN)) });

interface AdminOptions {
  pool: Pool;
}

/** Routes réservées aux admins, à déclarer dans le bloc protégé (request.user est défini). */
export function adminRoutes(app: FastifyInstance, { pool }: AdminOptions) {
  app.register(async (admin) => {
    // request.user vient d'être relu en base par requireUser : un admin rétrogradé perd l'accès tout de suite (CA-3)
    admin.addHook('onRequest', async (request) => {
      if (!request.user.is_admin) throw new ApiError(403, 'FORBIDDEN', 'Accès réservé aux administrateurs.');
    });

    admin.get('/admin/stats', async () => {
      const { rows } = await pool.query(`SELECT
          (SELECT count(*) FROM users)::int AS users,
          (SELECT count(*) FROM users WHERE is_admin)::int AS admins,
          (SELECT count(*) FROM cards)::int AS cards,
          (SELECT count(*) FROM generations WHERE kind = 'summary')::int AS summaries,
          (SELECT count(*) FROM generations WHERE kind = 'course')::int AS courses,
          (SELECT count(*) FROM blocked_domains)::int AS blocked_domains`);
      return { stats: rows[0] };
    });

    admin.get('/admin/users', async () => {
      const { rows } = await pool.query(`SELECT u.id, u.first_name, u.last_name, u.email, u.created_at, u.is_admin,
          (SELECT count(*) FROM cards c WHERE c.user_id = u.id)::int AS card_count,
          (SELECT count(*) FROM generations g WHERE g.user_id = u.id)::int AS generation_count
        FROM users u ORDER BY u.created_at DESC, u.id DESC`);
      return { users: rows };
    });

    // Un seul DELETE, filtré sur is_admin : PostgreSQL supprime le reste en cascade, tout ou rien
    admin.delete('/admin/users/:id', async (request, reply) => {
      const { id } = parse(idParams, request.params);
      const { rowCount } = await pool.query('DELETE FROM users WHERE id = $1 AND NOT is_admin', [id]);
      if (rowCount === 0) {
        const { rows } = await pool.query('SELECT is_admin FROM users WHERE id = $1', [id]);
        if (rows[0]?.is_admin) throw new ApiError(403, 'ADMIN_PROTECTED', 'Un compte administrateur ne peut pas être supprimé ici.');
        throw new ApiError(404, 'NOT_FOUND', 'Utilisateur introuvable.');
      }
      return reply.status(204).send();
    });

    admin.get('/admin/blocked-domains', async () => {
      const { rows } = await pool.query('SELECT domain, reason FROM blocked_domains ORDER BY domain');
      return { blocked_domains: rows };
    });

    admin.post('/admin/blocked-domains', async (request, reply) => {
      const body = parse(blockedDomainBody, request.body);
      try {
        const { rows } = await pool.query(
          'INSERT INTO blocked_domains (domain, reason) VALUES ($1, $2) RETURNING domain, reason', [body.domain, body.reason]);
        return reply.status(201).send({ blocked_domain: rows[0] });
      } catch (error) {
        if (isViolation(error, 'blocked_domains_pkey')) {
          throw new ApiError(409, 'DOMAIN_ALREADY_BLOCKED', 'Ce domaine est déjà interdit.');
        }
        throw error;
      }
    });

    admin.delete('/admin/blocked-domains/:domain', async (request, reply) => {
      const { domain } = parse(domainParams, request.params);
      const { rowCount } = await pool.query('DELETE FROM blocked_domains WHERE domain = $1', [domain]);
      if (rowCount === 0) throw new ApiError(404, 'NOT_FOUND', 'Domaine introuvable.');
      return reply.status(204).send();
    });
  });
}
