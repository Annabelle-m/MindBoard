// npm run create-admins : crée le compte admin ADMIN_1_* de .env, et ADMIN_2_* s'il est renseigné.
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
  console.log(`Compte(s) admin prêt(s) : ${accounts.map((a) => a.email).join(', ')}`);
} catch (error) {
  console.error(`Échec : ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
