import { Writable } from 'node:stream';
import { afterAll, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { createPool } from '../src/db.ts';
import { testConfig } from './helpers/db.ts';

let logs = '';
const logStream = new Writable({
  write(chunk, _encoding, done) {
    logs += chunk.toString();
    done();
  },
});
const { database, jwtSecret, llmEncryptionKey } = testConfig();
const pool = createPool(database);
const app = buildApp({ pool, jwtSecret, llmEncryptionKey, logStream });
app.post('/test/sql-error', async (request) => {
  const { content } = request.body as { content: string };
  // Prénom vide : refusé par users_first_name_len. PostgreSQL recopie la ligne entière dans « detail ».
  await pool.query(
    "INSERT INTO users (first_name, last_name, email, password_hash) VALUES ('', $1, 'x@exemple.fr', 'h')",
    [content],
  );
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

it('CA-7 : l’erreur est journalisée sans jeton, ni corps, ni valeurs recopiées par PostgreSQL', async () => {
  const res = await app.inject({
    method: 'POST',
    url: '/test/sql-error',
    headers: { authorization: 'Bearer JETON-SECRET' },
    payload: { content: 'CONTENU-PRIVE' },
  });
  expect(res.statusCode).toBe(500);
  // L'erreur reste diagnosticable côté serveur
  expect(logs).toContain('users_first_name_len');
  expect(logs).not.toContain('JETON-SECRET');
  expect(logs).not.toContain('CONTENU-PRIVE');
});
