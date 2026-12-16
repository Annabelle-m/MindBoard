// Mot de passe oublié (spec docs/specs/auth.md#mot-de-passe-oublié, CA-25 à CA-31, tâche A-11).
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { createPool } from '../src/db.ts';
import { asOwner, resetTestDatabase, testConfig } from './helpers/db.ts';

const { database, jwtSecret, llmEncryptionKey } = testConfig();
const pool = createPool(database);
const app = buildApp({ pool, jwtSecret, llmEncryptionKey });

const ana = { first_name: 'Ana', last_name: 'Martin', email: 'ana@exemple.fr', password: 'mot-de-passe' };
const CODE_FORMAT = /^([0-9A-HJKMNP-TV-Z]{4}-){3}[0-9A-HJKMNP-TV-Z]{4}$/;

const post = (url: string, payload: object, headers: Record<string, string> = {}) =>
  app.inject({ method: 'POST', url, payload, headers });
const login = (email: string, password: string) => post('/auth/login', { email, password });
const reset = (payload: object) => post('/auth/reset-password', payload);

/** Inscrit Ana et renvoie son code de récupération. */
async function registerAna(): Promise<string> {
  return (await post('/auth/register', ana)).json().recovery_code;
}
const hashes = async () =>
  (await pool.query('SELECT email, password_hash, recovery_code_hash FROM users ORDER BY id')).rows;

beforeEach(() => resetTestDatabase());
afterAll(async () => {
  await app.close();
  await pool.end();
});

describe('code de récupération à l’inscription', () => {
  it('CA-25 : format XXXX-XXXX-XXXX-XXXX, seul son hash argon2id est en base', async () => {
    const code = await registerAna();
    expect(code).toMatch(CODE_FORMAT);
    const [row] = await hashes();
    expect(row.recovery_code_hash).toMatch(/^\$argon2id\$/);
    expect(row.recovery_code_hash).not.toContain(code.replaceAll('-', ''));
  });

  it('CA-25 : deux comptes reçoivent deux codes différents', async () => {
    const first = await registerAna();
    const second = (await post('/auth/register', { ...ana, email: 'tom@exemple.fr' })).json().recovery_code;
    expect(first).not.toBe(second);
  });
});

describe('POST /auth/reset-password', () => {
  it('CA-26 : bon code → 200 et nouveau code ; le nouveau mot de passe remplace l’ancien', async () => {
    const code = await registerAna();
    const res = await reset({ email: 'Ana@Exemple.fr', recovery_code: code, new_password: 'nouveau-secret' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ recovery_code: expect.stringMatching(CODE_FORMAT) });
    expect(res.json().recovery_code).not.toBe(code);
    expect((await login(ana.email, 'nouveau-secret')).statusCode).toBe(200);
    expect((await login(ana.email, ana.password)).statusCode).toBe(401);
  });

  it('CA-26 : casse, espaces et tirets du code sont ignorés', async () => {
    const code = await registerAna();
    const typed = ` ${code.toLowerCase().replaceAll('-', ' ')} `;
    const res = await reset({ email: ana.email, recovery_code: typed, new_password: 'nouveau-secret' });
    expect(res.statusCode).toBe(200);
  });

  it('CA-27 : le code utilisé ne sert plus, le nouveau code fonctionne', async () => {
    const code = await registerAna();
    const next = (await reset({ email: ana.email, recovery_code: code, new_password: 'premier-essai' })).json().recovery_code;

    const reused = await reset({ email: ana.email, recovery_code: code, new_password: 'second-essai' });
    expect(reused.statusCode).toBe(401);
    expect((await login(ana.email, 'premier-essai')).statusCode).toBe(200);

    expect((await reset({ email: ana.email, recovery_code: next, new_password: 'second-essai' })).statusCode).toBe(200);
    expect((await login(ana.email, 'second-essai')).statusCode).toBe(200);
  });

  it('CA-27 : deux réinitialisations simultanées avec le même code → une seule réussit', async () => {
    const code = await registerAna();
    const responses = await Promise.all([
      reset({ email: ana.email, recovery_code: code, new_password: 'essai-numero-1' }),
      reset({ email: ana.email, recovery_code: code, new_password: 'essai-numero-2' }),
    ]);
    expect(responses.map((r) => r.statusCode).sort()).toEqual([200, 401]);
    const winner = responses.findIndex((r) => r.statusCode === 200) + 1;
    expect((await login(ana.email, `essai-numero-${winner}`)).statusCode).toBe(200);
  });

  it('CA-28 : email inconnu, compte sans code ou mauvais code → même 401, rien ne change', async () => {
    const code = await registerAna();
    await post('/auth/register', { ...ana, email: 'tom@exemple.fr' });
    await asOwner((client) => client.query("UPDATE users SET recovery_code_hash = NULL WHERE email = 'tom@exemple.fr'"));
    const before = await hashes();

    const wrongCode = code.startsWith('0') ? `1${code.slice(1)}` : `0${code.slice(1)}`;
    const responses = await Promise.all([
      reset({ email: 'inconnu@exemple.fr', recovery_code: code, new_password: 'nouveau-secret' }),
      reset({ email: 'tom@exemple.fr', recovery_code: code, new_password: 'nouveau-secret' }),
      reset({ email: ana.email, recovery_code: wrongCode, new_password: 'nouveau-secret' }),
    ]);
    for (const res of responses) {
      expect(res.statusCode).toBe(401);
      expect(res.json()).toEqual(responses[0].json());
      expect(res.json().error.code).toBe('INVALID_RECOVERY_CODE');
    }
    expect(await hashes()).toEqual(before);
  });

  it.each([
    ['email mal formé', { email: 'ana@' }, 'email', 'invalid_format'],
    ['code trop court', { recovery_code: 'ABCD-EFGH' }, 'recovery_code', 'invalid_format'],
    ['code avec un I', { recovery_code: 'IIII-AAAA-BBBB-CCCC' }, 'recovery_code', 'invalid_format'],
    ['code absent', { recovery_code: undefined }, 'recovery_code', 'required'],
    ['nouveau mot de passe trop court', { new_password: '1234567' }, 'new_password', 'too_small'],
    ['champ inconnu', { password: 'x' }, 'password', 'unknown'],
  ])('CA-29 : %s → 400, rien ne change', async (_name, change, field, issue) => {
    const code = await registerAna();
    const before = await hashes();
    const res = await reset({ email: ana.email, recovery_code: code, new_password: 'nouveau-secret', ...change });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details).toEqual([{ field, issue }]);
    expect(await hashes()).toEqual(before);
  });

  it('accessible sans jeton', async () => {
    const code = await registerAna();
    const res = await reset({ email: ana.email, recovery_code: code, new_password: 'nouveau-secret' });
    expect(res.statusCode).toBe(200);
  });
});

describe('POST /me/recovery-code', () => {
  async function anaSession() {
    const code = await registerAna();
    const { token } = (await login(ana.email, ana.password)).json();
    return { code, headers: { authorization: `Bearer ${token}` } };
  }

  it('CA-30 : bon mot de passe → 201 et nouveau code ; l’ancien ne sert plus', async () => {
    const { code, headers } = await anaSession();
    const res = await post('/me/recovery-code', { password: ana.password }, headers);
    expect(res.statusCode).toBe(201);
    const next = res.json().recovery_code;
    expect(next).toMatch(CODE_FORMAT);
    expect((await reset({ email: ana.email, recovery_code: code, new_password: 'nouveau-secret' })).statusCode).toBe(401);
    expect((await reset({ email: ana.email, recovery_code: next, new_password: 'nouveau-secret' })).statusCode).toBe(200);
  });

  it('CA-30 : donne un code à un compte qui n’en avait pas', async () => {
    const { headers } = await anaSession();
    await asOwner((client) => client.query('UPDATE users SET recovery_code_hash = NULL'));
    expect((await app.inject({ method: 'GET', url: '/me', headers })).json().user.has_recovery_code).toBe(false);
    expect((await post('/me/recovery-code', { password: ana.password }, headers)).statusCode).toBe(201);
    expect((await app.inject({ method: 'GET', url: '/me', headers })).json().user.has_recovery_code).toBe(true);
  });

  it('CA-30 : mot de passe faux → 403, absent → 400 ; l’ancien code reste valable', async () => {
    const { code, headers } = await anaSession();
    const wrong = await post('/me/recovery-code', { password: 'pas-le-bon' }, headers);
    expect(wrong.statusCode).toBe(403);
    expect(wrong.json().error.code).toBe('WRONG_PASSWORD');
    const missing = await post('/me/recovery-code', {}, headers);
    expect(missing.statusCode).toBe(400);
    expect((await reset({ email: ana.email, recovery_code: code, new_password: 'nouveau-secret' })).statusCode).toBe(200);
  });

  it('sans jeton → 401', async () => {
    await registerAna();
    expect((await post('/me/recovery-code', { password: ana.password })).statusCode).toBe(401);
  });
});

describe('CA-31 : le hash du code n’est jamais renvoyé', () => {
  it('ni par /auth/login, ni par /me, ni par /admin/users', async () => {
    await registerAna();
    const loginRes = await login(ana.email, ana.password);
    const headers = { authorization: `Bearer ${loginRes.json().token}` };
    const meRes = await app.inject({ method: 'GET', url: '/me', headers });
    await asOwner((client) => client.query('UPDATE users SET is_admin = true'));
    const adminRes = await app.inject({ method: 'GET', url: '/admin/users', headers });
    expect(adminRes.statusCode).toBe(200);
    for (const res of [loginRes, meRes, adminRes]) {
      expect(res.body).not.toContain('recovery_code_hash');
      expect(res.body).not.toContain('$argon2');
    }
  });
});
