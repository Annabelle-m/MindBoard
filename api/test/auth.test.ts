import { SignJWT } from 'jose';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { createPool } from '../src/db.ts';
import { asOwner, resetTestDatabase, testConfig } from './helpers/db.ts';

const { database, jwtSecret, llmEncryptionKey } = testConfig();
const pool = createPool(database);
const app = buildApp({ pool, jwtSecret, llmEncryptionKey });

const ana = { first_name: 'Ana', last_name: 'Martin', email: 'Ana@Exemple.fr', password: 'mot-de-passe' };
const anaUser = {
  id: expect.any(Number), first_name: 'Ana', last_name: 'Martin', email: 'ana@exemple.fr',
  created_at: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
  is_admin: false, // admin CA-1 : une inscription ne crée jamais d'admin
  has_recovery_code: true, // CA-25 : code de récupération créé à l'inscription
};

const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
const register = (payload: object = ana) => post('/auth/register', payload);
const login = (email: string, password: string) => post('/auth/login', { email, password });
const me = (authorization?: string) =>
  app.inject({ method: 'GET', url: '/me', headers: authorization ? { authorization } : {} });
const countUsers = async () => (await pool.query('SELECT count(*)::int AS n FROM users')).rows[0].n;

/** Fabrique un jeton, par défaut identique à ceux de l'API. */
function makeToken({ sub = '1', secret = jwtSecret, expiresIn = 60, alg = 'HS256' } = {}) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT().setProtectedHeader({ alg }).setSubject(sub)
    .setIssuedAt(now).setExpirationTime(now + expiresIn).sign(new TextEncoder().encode(secret));
}

beforeEach(() => resetTestDatabase());
afterAll(async () => {
  await app.close();
  await pool.end();
});

describe('POST /auth/register', () => {
  it('CA-1 : crée le compte, email en minuscules, sans renvoyer le hachage', async () => {
    const res = await register({ ...ana, first_name: '  Ana ' });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ user: anaUser, recovery_code: expect.stringMatching(/^([0-9A-HJKMNP-TV-Z]{4}-){3}[0-9A-HJKMNP-TV-Z]{4}$/) });
    const { rows } = await pool.query('SELECT first_name, email FROM users');
    expect(rows).toEqual([{ first_name: 'Ana', email: 'ana@exemple.fr' }]);
  });

  it('CA-2 : même email avec une autre casse → 409, un seul compte', async () => {
    await register();
    const res = await register({ ...ana, email: 'ANA@exemple.FR' });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: { code: 'EMAIL_TAKEN', message: expect.any(String) } });
    expect(await countUsers()).toBe(1);
  });

  it('CA-2 : deux inscriptions simultanées → un seul compte', async () => {
    const responses = await Promise.all([register(), register()]);
    expect(responses.map((res) => res.statusCode).sort()).toEqual([201, 409]);
    expect(await countUsers()).toBe(1);
  });

  it.each([
    ['email mal formé', { email: 'ana@' }, 'email', 'invalid_format'],
    ['email trop long', { email: `${'a'.repeat(250)}@x.fr` }, 'email', 'too_big'],
    ['mot de passe de 7 caractères', { password: '1234567' }, 'password', 'too_small'],
    ['mot de passe de 129 caractères', { password: 'x'.repeat(129) }, 'password', 'too_big'],
    ['prénom fait d’espaces', { first_name: '   ' }, 'first_name', 'too_small'],
    ['prénom avec un caractère nul', { first_name: 'A\u0000' }, 'first_name', 'invalid_format'],
    ['nom trop long', { last_name: 'x'.repeat(101) }, 'last_name', 'too_big'],
    ['nom absent', { last_name: undefined }, 'last_name', 'required'],
    ['nom qui n’est pas un texte', { last_name: 12 }, 'last_name', 'invalid_type'],
    ['champ inconnu', { role: 'admin' }, 'role', 'unknown'],
  ])('CA-3 : %s → 400, rien en base', async (_name, change, field, issue) => {
    const res = await register({ ...ana, ...change });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toEqual({ code: 'VALIDATION_ERROR', message: expect.any(String), details: [{ field, issue }] });
    expect(await countUsers()).toBe(0);
  });

  it('CA-3 : chaque champ en cause est listé ; corps absent → 400', async () => {
    const res = await register({});
    expect(res.json().error.details).toEqual(
      ['first_name', 'last_name', 'email', 'password'].map((field) => ({ field, issue: 'required' })),
    );
    expect((await app.inject({ method: 'POST', url: '/auth/register' })).statusCode).toBe(400);
  });

  it('CA-4 : mot de passe stocké en argon2id, avec un sel différent par compte', async () => {
    await register();
    await register({ ...ana, email: 'autre@exemple.fr' });
    const { rows } = await pool.query('SELECT password_hash FROM users ORDER BY id');
    for (const { password_hash } of rows) {
      expect(password_hash).toMatch(/^\$argon2id\$/);
      expect(password_hash).not.toContain(ana.password);
    }
    expect(rows[0].password_hash).not.toBe(rows[1].password_hash);
  });
});

describe('POST /auth/login', () => {
  it('CA-5 : jeton valable 2 heures et utilisateur', async () => {
    await register();
    const before = Date.now();
    const res = await login('ANA@exemple.fr', ana.password);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ token: expect.any(String), expires_at: expect.any(String), user: anaUser });

    const { token, expires_at } = res.json();
    const lifetime = Date.parse(expires_at) - before;
    expect(Math.abs(lifetime - 2 * 3600 * 1000)).toBeLessThan(5000);
    // Le jeton expire à la date annoncée et ne contient que l'identifiant
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    expect(payload).toEqual({ sub: String(res.json().user.id), iat: expect.any(Number), exp: Date.parse(expires_at) / 1000 });
  });

  it('CA-6 : email inconnu et mauvais mot de passe → même réponse 401', async () => {
    await register();
    const wrongPassword = await login(ana.email, 'mauvais-mot-de-passe');
    const unknownEmail = await login('inconnu@exemple.fr', ana.password);
    expect(wrongPassword.statusCode).toBe(401);
    expect(wrongPassword.json().error.code).toBe('UNAUTHORIZED');
    expect(unknownEmail.statusCode).toBe(401);
    expect(unknownEmail.body).toBe(wrongPassword.body);
  });

  it('une tentative d’injection SQL dans l’email est refusée', async () => {
    await register();
    const res = await login("' OR 1=1 --", ana.password);
    expect(res.statusCode).toBe(400);
  });
});

describe('GET /me', () => {
  it('CA-8 : renvoie l’utilisateur du jeton, pas un autre', async () => {
    await register({ ...ana, first_name: 'Tom', email: 'tom@exemple.fr' });
    await register();
    const { token } = (await login(ana.email, ana.password)).json();
    const res = await me(`Bearer ${token}`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ user: anaUser });
  });

  it('CA-7 : le jeton fabriqué par les tests est accepté (témoin des refus suivants)', async () => {
    await register();
    expect((await me(`Bearer ${await makeToken()}`)).statusCode).toBe(200);
  });

  it.each<[string, () => Promise<string | undefined>]>([
    ['sans jeton', async () => undefined],
    ['jeton illisible', async () => 'Bearer pas-un-jeton'],
    ['jeton sans « Bearer »', async () => makeToken()],
    ['jeton signé avec un autre secret', async () => `Bearer ${await makeToken({ secret: 'autre-secret-de-plus-de-32-caracteres' })}`],
    ['jeton expiré', async () => `Bearer ${await makeToken({ expiresIn: -1 })}`],
    ['autre algorithme de signature', async () => `Bearer ${await makeToken({ alg: 'HS512' })}`],
    ['jeton non signé (alg none)', async () => {
      const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
      return `Bearer ${part({ alg: 'none' })}.${part({ sub: '1', exp: 9_999_999_999 })}.`;
    }],
  ])('CA-7 : %s → 401', async (_name, authorization) => {
    await register();
    const res = await me(await authorization());
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: { code: 'UNAUTHORIZED', message: expect.any(String) } });
  });

  it('CA-12 : jeton d’un compte qui n’existe plus → 401', async () => {
    await register();
    const { token } = (await login(ana.email, ana.password)).json();
    await asOwner((client) => client.query('DELETE FROM users'));
    expect((await me(`Bearer ${token}`)).statusCode).toBe(401);
  });
});
