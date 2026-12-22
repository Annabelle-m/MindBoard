// Espace admin : spec docs/specs/admin.md (CA-1 à CA-12).
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createAdmins, readAdminAccounts } from '../src/admins.ts';
import { buildApp } from '../src/app.ts';
import { createPool } from '../src/db.ts';
import { asOwner, resetTestDatabase, testConfig } from './helpers/db.ts';
import { createSession, type Session } from './helpers/session.ts';

const { database, jwtSecret, llmEncryptionKey } = testConfig();
const pool = createPool(database);
const app = buildApp({ pool, jwtSecret, llmEncryptionKey });
let admin: Session;
let ana: Session;
let tom: Session;

const SEED_DOMAINS = ['facebook.com', 'linkedin.com'];
const setAdmin = (user: Session, value: boolean) =>
  asOwner((client) => client.query('UPDATE users SET is_admin = $2 WHERE id = $1', [user.id, value]));

beforeEach(async () => {
  await resetTestDatabase();
  await asOwner((client) => client.query('DELETE FROM blocked_domains WHERE domain <> ALL($1)', [SEED_DOMAINS]));
  admin = await createSession(app, 'admin');
  ana = await createSession(app, 'ana');
  tom = await createSession(app, 'tom');
  await setAdmin(admin, true);
});
afterAll(async () => {
  await asOwner((client) => client.query('DELETE FROM blocked_domains WHERE domain <> ALL($1)', [SEED_DOMAINS]));
  await app.close();
  await pool.end();
});

const article = { url: 'https://exemple.fr/article', title: 'Un article', kind: 'article', content: 'Texte.' };
const addCard = async (user: Session, url = article.url) =>
  expect((await user.request('POST', '/cards', { ...article, url })).statusCode).toBe(201);
const addGeneration = (user: Session, kind: 'summary' | 'course') =>
  pool.query("INSERT INTO generations (user_id, kind, title, provider, model) VALUES ($1, $2, 'T', 'groq', 'm')", [user.id, kind]);
const count = async (table: string) => (await pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;
const snapshot = async () => ({
  users: (await pool.query('SELECT * FROM users ORDER BY id')).rows,
  cards: await count('cards'),
  domains: (await pool.query('SELECT * FROM blocked_domains ORDER BY domain')).rows,
});

const ROUTES = [
  ['GET', '/admin/stats'],
  ['GET', '/admin/users'],
  ['DELETE', '/admin/users/2'],
  ['GET', '/admin/blocked-domains'],
  ['POST', '/admin/blocked-domains', { domain: 'exemple.fr', reason: 'Test' }],
  ['DELETE', '/admin/blocked-domains/linkedin.com'],
] as const;

describe('accès', () => {
  it('CA-1 : GET /me renvoie is_admin', async () => {
    expect((await admin.request('GET', '/me')).json().user.is_admin).toBe(true);
    expect((await ana.request('GET', '/me')).json().user.is_admin).toBe(false);
  });

  it.each(ROUTES)('CA-2 : %s %s sans jeton → 401', async (method, url, payload?: object) => {
    const res = await app.inject({ method, url, payload });
    expect(res.statusCode).toBe(401);
  });

  it.each(ROUTES)('CA-2 : %s %s par un non-admin → 403, rien ne change', async (method, url, payload?: object) => {
    const before = await snapshot();
    const res = await ana.request(method, url, payload);
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
    expect(await snapshot()).toEqual(before);
  });

  it('CA-3 : un admin rétrogradé perd l’accès avec le même jeton', async () => {
    expect((await admin.request('GET', '/admin/stats')).statusCode).toBe(200);
    await setAdmin(admin, false);
    expect((await admin.request('GET', '/admin/stats')).statusCode).toBe(403);
  });
});

describe('statistiques et utilisateurs', () => {
  it('CA-4 : GET /admin/stats compte tout', async () => {
    await addCard(ana);
    await addCard(ana, 'https://exemple.fr/2');
    await addCard(tom);
    await addGeneration(ana, 'summary');
    await addGeneration(tom, 'summary');
    await addGeneration(tom, 'course');
    const res = await admin.request('GET', '/admin/stats');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ stats: { users: 3, admins: 1, cards: 3, summaries: 2, courses: 1, blocked_domains: 2 } });
  });

  it('CA-5 : GET /admin/users liste tout le monde, du plus récent au plus ancien, sans données privées', async () => {
    await addCard(ana);
    await addCard(ana, 'https://exemple.fr/2');
    await addGeneration(ana, 'course');
    const res = await admin.request('GET', '/admin/users');
    expect(res.statusCode).toBe(200);
    const { users } = res.json();
    expect(users.map((u: { id: number }) => u.id)).toEqual([tom.id, ana.id, admin.id]);
    expect(users[1]).toEqual({
      id: ana.id, first_name: 'ana', last_name: 'Test', email: 'ana@exemple.fr', created_at: expect.any(String),
      is_admin: false, card_count: 2, generation_count: 1,
    });
    expect(users[2]).toMatchObject({ is_admin: true, card_count: 0, generation_count: 0 });
    expect(res.body).not.toContain('password');
  });
});

describe('DELETE /admin/users/:id', () => {
  it('CA-6 : supprime un non-admin et ses données, pas celles des autres', async () => {
    await addCard(ana);
    await addCard(tom);
    await addGeneration(ana, 'summary');
    const res = await admin.request('DELETE', `/admin/users/${ana.id}`);
    expect(res.statusCode).toBe(204);
    expect((await pool.query('SELECT id FROM users ORDER BY id')).rows.map((r) => r.id)).toEqual([admin.id, tom.id]);
    expect(await count('cards')).toBe(1);
    expect(await count('generations')).toBe(0);
    expect((await ana.request('GET', '/me')).statusCode).toBe(401);
  });

  it('CA-7 : un admin (y compris soi-même) est protégé', async () => {
    const other = await createSession(app, 'autre-admin');
    await setAdmin(other, true);
    for (const target of [other, admin]) {
      const before = await snapshot();
      const res = await admin.request('DELETE', `/admin/users/${target.id}`);
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('ADMIN_PROTECTED');
      expect(await snapshot()).toEqual(before);
    }
  });

  it.each([['999999', 404], ['abc', 400], ['0', 400]])('CA-7 : identifiant %s → %i', async (id, status) => {
    const before = await snapshot();
    expect((await admin.request('DELETE', `/admin/users/${id}`)).statusCode).toBe(status);
    expect(await snapshot()).toEqual(before);
  });
});

describe('domaines interdits', () => {
  it('CA-8 : GET /admin/blocked-domains, triés par domaine', async () => {
    const res = await admin.request('GET', '/admin/blocked-domains');
    expect(res.statusCode).toBe(200);
    expect(res.json().blocked_domains).toEqual([
      { domain: 'facebook.com', reason: expect.any(String) },
      { domain: 'linkedin.com', reason: expect.any(String) },
    ]);
  });

  it('CA-9 : ajoute un domaine normalisé, qui bloque ensuite les cartes et sous-domaines', async () => {
    const res = await admin.request('POST', '/admin/blocked-domains', { domain: '  WWW.Exemple.FR ', reason: ' Interdit ' });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ blocked_domain: { domain: 'exemple.fr', reason: 'Interdit' } });
    for (const url of ['https://exemple.fr/a', 'https://blog.exemple.fr/a']) {
      const card = await ana.request('POST', '/cards', { ...article, url });
      expect(card.statusCode).toBe(422);
      expect(card.json().error.code).toBe('DOMAIN_BLOCKED');
    }
  });

  it('CA-10 : domaine déjà interdit → 409', async () => {
    const before = await snapshot();
    const res = await admin.request('POST', '/admin/blocked-domains', { domain: 'LinkedIn.com', reason: 'Encore' });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('DOMAIN_ALREADY_BLOCKED');
    expect(await snapshot()).toEqual(before);
  });

  it.each([
    [{ domain: 'localhost', reason: 'x' }, 'domain'],
    [{ domain: 'https://x.fr', reason: 'x' }, 'domain'],
    [{ domain: '', reason: 'x' }, 'domain'],
    [{ domain: 'x.fr', reason: '  ' }, 'reason'],
    [{ domain: 'x.fr', reason: 'a'.repeat(301) }, 'reason'],
    [{ domain: 'x.fr', reason: 'x', extra: 1 }, 'extra'],
  ])('CA-10 : %o → 400 sur %s', async (payload, field) => {
    const before = await snapshot();
    const res = await admin.request('POST', '/admin/blocked-domains', payload);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details.map((d: { field: string }) => d.field)).toContain(field);
    expect(await snapshot()).toEqual(before);
  });

  it('CA-11 : retire un domaine sans toucher aux cartes ; absent → 404', async () => {
    await admin.request('POST', '/admin/blocked-domains', { domain: 'exemple.fr', reason: 'Test' });
    await asOwner((client) => client.query(
      "INSERT INTO cards (user_id, url, domain, title, kind, content) VALUES ($1, 'https://exemple.fr/x', 'exemple.fr', 'T', 'article', 'c')",
      [ana.id]));
    expect((await admin.request('DELETE', '/admin/blocked-domains/exemple.fr')).statusCode).toBe(204);
    expect(await count('cards')).toBe(1);
    await addCard(ana);
    expect((await admin.request('DELETE', '/admin/blocked-domains/exemple.fr')).statusCode).toBe(404);
  });
});

describe('droits de veille_api', () => {
  it('CA-12 : insérer ou modifier is_admin est refusé par PostgreSQL', async () => {
    await expect(pool.query(
      "INSERT INTO users (first_name, last_name, email, password_hash, is_admin) VALUES ('a', 'b', 'x@y.fr', 'h', true)",
    )).rejects.toMatchObject({ code: '42501' });
    await expect(pool.query('UPDATE users SET is_admin = true WHERE id = $1', [ana.id])).rejects.toMatchObject({ code: '42501' });
  });
});

describe('création des comptes admin', () => {
  const env = {
    ADMIN_1_EMAIL: 'Chef@Exemple.fr', ADMIN_1_PASSWORD: 'mot-de-passe-1',
    ADMIN_2_EMAIL: 'ana@exemple.fr', ADMIN_2_PASSWORD: 'mot-de-passe-2',
  };
  const login = (email: string, password: string) =>
    app.inject({ method: 'POST', url: '/auth/login', payload: { email, password } });

  it('CA-13 : crée ou promeut les deux comptes, mot de passe haché, sans doublon si relancé', async () => {
    for (let run = 0; run < 2; run++) await asOwner((client) => createAdmins(client, readAdminAccounts(env)));
    const { rows } = await pool.query("SELECT email, is_admin, password_hash FROM users WHERE email IN ('chef@exemple.fr', 'ana@exemple.fr') ORDER BY email");
    expect(rows.map((r) => [r.email, r.is_admin])).toEqual([['ana@exemple.fr', true], ['chef@exemple.fr', true]]);
    expect(rows.every((r) => r.password_hash.startsWith('$argon2id$'))).toBe(true);
    expect((await login('chef@exemple.fr', 'mot-de-passe-1')).json().user.is_admin).toBe(true);
    expect((await login('ana@exemple.fr', 'mot-de-passe-2')).statusCode).toBe(200);
  });

  it.each([
    [{ ADMIN_1_PASSWORD: 'change-me' }, 'ADMIN_1_PASSWORD'],
    [{ ADMIN_2_PASSWORD: 'court' }, 'ADMIN_2_PASSWORD'],
    [{ ADMIN_1_EMAIL: undefined }, 'ADMIN_1_EMAIL'],
    [{ ADMIN_2_EMAIL: 'pas-un-email' }, 'ADMIN_2_EMAIL'],
  ])('CA-13 : %o est refusé', (change, variable) => {
    expect(() => readAdminAccounts({ ...env, ...change })).toThrow(variable);
  });

  it('CA-13 : ADMIN_2 est facultatif, absent ou vide, seul le premier compte est lu', () => {
    const only1 = { ADMIN_1_EMAIL: 'chef@exemple.fr', ADMIN_1_PASSWORD: 'mot-de-passe-1' };
    expect(readAdminAccounts(only1).map((a) => a.email)).toEqual(['chef@exemple.fr']);
    expect(readAdminAccounts({ ...only1, ADMIN_2_EMAIL: '', ADMIN_2_PASSWORD: '' }).map((a) => a.email)).toEqual(['chef@exemple.fr']);
  });

  it.each([
    [{ ADMIN_2_EMAIL: 'ana@exemple.fr' }, 'ADMIN_2_PASSWORD'],
    [{ ADMIN_2_PASSWORD: 'mot-de-passe-2' }, 'ADMIN_2_EMAIL'],
    [{ ADMIN_1_EMAIL: undefined }, 'ADMIN_1_EMAIL'],
    [{ ADMIN_1_PASSWORD: '' }, 'ADMIN_1_PASSWORD'],
  ])('CA-13 : %o est refusé quand ADMIN_2 est facultatif', (change, variable) => {
    const base = { ADMIN_1_EMAIL: 'chef@exemple.fr', ADMIN_1_PASSWORD: 'mot-de-passe-1' };
    expect(() => readAdminAccounts({ ...base, ...change })).toThrow(variable);
  });
});
