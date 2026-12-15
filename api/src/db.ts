import pg from 'pg';
import type { Config } from './config.ts';

export function createPool(database: Config['database']): pg.Pool {
  const pool = new pg.Pool({ ...database, connectionTimeoutMillis: 3000 });
  // Sans écouteur, une connexion inactive coupée par PostgreSQL arrêterait tout le processus.
  // Le pool retire lui-même cette connexion et en ouvre une autre à la requête suivante.
  pool.on('error', (error) => console.error(`Connexion PostgreSQL perdue : ${error.message}`));
  return pool;
}
