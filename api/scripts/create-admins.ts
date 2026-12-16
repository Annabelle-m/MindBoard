// npm run create-admins : crée les deux comptes admin décrits dans .env (ADMIN_1_* et ADMIN_2_*).
// Se connecte avec le rôle propriétaire (POSTGRES_USER), seul autorisé à écrire users.is_admin.
import pg from 'pg';
import { createAdmins, readAdminAccounts } from '../src/admins.ts';
import { loadRootEnv, readSslOptions } from '../src/config.ts';

loadRootEnv();
const env = process.env;
try {
  const accounts = readAdminAccounts(env);
  const client = new pg.Client({
    host: env.POSTGRES_HOST ?? '127.0.0.1',
    port: Number(env.POSTGRES_PORT ?? 5432),
    database: env.POSTGRES_DB,
    user: env.POSTGRES_USER,
    password: env.POSTGRES_PASSWORD,
    ...readSslOptions(env.POSTGRES_SSL_CA),
  });
  await client.connect();
  try {
    await createAdmins(client, accounts);
  } finally {
    await client.end();
  }
  console.log(`Comptes admin prêts : ${accounts.map((a) => a.email).join(', ')}`);
} catch (error) {
  console.error(`Échec : ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
