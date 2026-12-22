// Création des comptes admin (spec docs/specs/admin.md, CA-13). Utilisé par scripts/create-admins.ts,
// avec le rôle propriétaire : veille_api n'a pas le droit d'écrire is_admin.
import argon2 from 'argon2';
import type pg from 'pg';
import { z } from 'zod';
import { emailField } from './auth.ts';

export interface AdminAccount {
  email: string;
  password: string;
  first_name: string;
  last_name: string;
}

const password = z.string().min(8).max(128).refine((value) => value !== 'change-me');

/**
 * Lit ADMIN_1_* (obligatoire) et ADMIN_2_* (facultatif : absent ou vide, seul le premier compte est lu).
 * L'erreur nomme les variables en cause, jamais leur valeur.
 */
export function readAdminAccounts(env: NodeJS.ProcessEnv): AdminAccount[] {
  const bad: string[] = [];
  const accounts: AdminAccount[] = [];
  for (const n of [1, 2] as const) {
    const rawEmail = env[`ADMIN_${n}_EMAIL`];
    const rawPassword = env[`ADMIN_${n}_PASSWORD`];
    if (n === 2 && !rawEmail && !rawPassword) continue;
    const email = emailField.safeParse(rawEmail);
    const pass = password.safeParse(rawPassword);
    if (!email.success) bad.push(`ADMIN_${n}_EMAIL`);
    if (!pass.success) bad.push(`ADMIN_${n}_PASSWORD`);
    if (email.success && pass.success) accounts.push({ email: email.data, password: pass.data, first_name: 'Admin', last_name: String(n) });
  }
  if (bad.length > 0) {
    throw new Error(`Variables absentes ou incorrectes dans .env : ${bad.join(', ')} (mot de passe : 8 caractères au moins, pas « change-me »).`);
  }
  if (accounts.length === 2 && accounts[0]!.email === accounts[1]!.email) throw new Error('ADMIN_1_EMAIL et ADMIN_2_EMAIL doivent être différents.');
  return accounts;
}

/** Crée chaque compte admin, ou promeut le compte existant et remplace son mot de passe. Relancer ne crée pas de doublon. */
export async function createAdmins(client: pg.Client, accounts: AdminAccount[]): Promise<void> {
  await client.query('BEGIN');
  try {
    for (const account of accounts) {
      await client.query(
        `INSERT INTO users (first_name, last_name, email, password_hash, is_admin) VALUES ($1, $2, $3, $4, true)
         ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, is_admin = true`,
        [account.first_name, account.last_name, account.email, await argon2.hash(account.password)],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}
