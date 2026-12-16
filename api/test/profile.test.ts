import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { createPool } from '../src/db.ts';
import { resetTestDatabase, testConfig } from './helpers/db.ts';
import { createSession, type Session } from './helpers/session.ts';

const { database, jwtSecret, llmEncryptionKey } = testConfig();
const pool = createPool(database);
const app = buildApp({ pool, jwtSecret, llmEncryptionKey });
let ana: Session;
let tom: Session;

const PASSWORD = 'mot-de-passe';
const NEW_PASSWORD = 'nouveau-mot-de-passe';

beforeEach(async () => {
  await resetTestDatabase();
  ana = await createSession(app, 'ana');
  tom = await createSession(app, 'tom');
});
afterAll(async () => {
  await app.close();
  await pool.end();
});

const login = (email: string, password: string) =>
  app.inject({ method: 'POST', url: '/auth/login', payload: { email, password } });
const patch = (payload: object, user = ana) => user.request('PATCH', '/me', payload);
const rows = async () => (await pool.query('SELECT * FROM users ORDER BY id')).rows;
const count = async (table: string) => (await pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;

/** Vérifie un refus, et que la table des utilisateurs est strictement inchangée. */
async function expectRefused(send: () => Promise<{ statusCode: number; json(): any }>, status: number, code: string) {
  const before = await rows();
  const res = await send();
  expect(res.statusCode).toBe(status);
  expect(res.json().error.code).toBe(code);
  expect(await rows()).toEqual(before);
  return res;
}

describe('PATCH /me : informations', () => {
  it('CA-14 : modifie le prénom et le nom sans demander de mot de passe', async () => {
    const res = await patch({ first_name: '  Anaïs ', last_name: 'Dupont' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      user: { id: ana.id, first_name: 'Anaïs', last_name: 'Dupont', email: 'ana@exemple.fr', created_at: expect.any(String), is_admin: false, has_recovery_code: true },
    });
    expect((await ana.request('GET', '/me')).json().user).toMatchObject({ first_name: 'Anaïs', last_name: 'Dupont' });
  });

  it('CA-14 : les champs absents ne changent pas', async () => {
    await patch({ first_name: 'Anaïs' });
    expect((await ana.request('GET', '/me')).json().user).toMatchObject({ first_name: 'Anaïs', last_name: 'Test', email: 'ana@exemple.fr' });
  });

  it('CA-15 : changer l’email avec le bon mot de passe, en minuscules', async () => {
    const res = await patch({ email: 'Ana.Nouvelle@Exemple.FR', current_password: PASSWORD });
    expect(res.statusCode).toBe(200);
    expect(res.json().user.email).toBe('ana.nouvelle@exemple.fr');
    expect((await login('ana.nouvelle@exemple.fr', PASSWORD)).statusCode).toBe(200);
    expect((await login('ana@exemple.fr', PASSWORD)).statusCode).toBe(401);
  });

  it.each<[string, object, number, string]>([
    ['mot de passe faux', { current_password: 'faux-mot-de-passe' }, 403, 'WRONG_PASSWORD'],
    ['mot de passe absent', {}, 400, 'VALIDATION_ERROR'],
  ])('CA-16 : changer l’email avec un %s → refusé, rien ne change', async (_name, extra, status, code) => {
    const res = await expectRefused(() => patch({ email: 'autre@exemple.fr', ...extra }), status, code);
    if (status === 400) expect(res.json().error.details).toEqual([{ field: 'current_password', issue: 'required' }]);
  });

  it('CA-17 : email déjà pris, même avec une autre casse → 409 ; son propre email → 200', async () => {
    await expectRefused(() => patch({ email: 'TOM@exemple.fr', current_password: PASSWORD }), 409, 'EMAIL_TAKEN');
    expect((await patch({ email: 'Ana@exemple.fr', current_password: PASSWORD })).statusCode).toBe(200);
  });

  it('CA-20 : ne touche pas aux autres comptes et ne renvoie pas le hachage', async () => {
    const tomBefore = (await rows()).find((row) => row.id === tom.id);
    const res = await patch({ first_name: 'Pirate', last_name: 'Pirate' });
    expect(res.body).not.toMatch(/password/i);
    expect((await rows()).find((row) => row.id === tom.id)).toEqual(tomBefore);
    expect((await tom.request('GET', '/me')).json().user.first_name).toBe('tom');
  });
});

describe('PATCH /me : mot de passe', () => {
  it('CA-18 : le nouveau mot de passe est haché en argon2id et remplace l’ancien', async () => {
    const res = await patch({ new_password: NEW_PASSWORD, current_password: PASSWORD });
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain(NEW_PASSWORD);
    const { rows: [row] } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [ana.id]);
    expect(row.password_hash).toMatch(/^\$argon2id\$/);
    expect(row.password_hash).not.toContain(NEW_PASSWORD);
    expect((await login('ana@exemple.fr', NEW_PASSWORD)).statusCode).toBe(200);
    expect((await login('ana@exemple.fr', PASSWORD)).statusCode).toBe(401);
  });

  it.each<[string, object, number, string]>([
    ['mot de passe faux', { current_password: 'faux-mot-de-passe' }, 403, 'WRONG_PASSWORD'],
    ['mot de passe absent', {}, 400, 'VALIDATION_ERROR'],
  ])('CA-16 : nouveau mot de passe avec un %s → refusé, l’ancien reste valable', async (_name, extra, status, code) => {
    await expectRefused(() => patch({ new_password: NEW_PASSWORD, ...extra }), status, code);
    expect((await login('ana@exemple.fr', PASSWORD)).statusCode).toBe(200);
  });

  it('le jeton déjà émis reste valable après un changement de mot de passe (limite assumée)', async () => {
    await patch({ new_password: NEW_PASSWORD, current_password: PASSWORD });
    expect((await ana.request('GET', '/me')).statusCode).toBe(200);
  });
});

describe('PATCH /me : données invalides', () => {
  it.each<[string, object, string, string]>([
    ['email mal formé', { email: 'ana@', current_password: PASSWORD }, 'email', 'invalid_format'],
    ['email trop long', { email: `${'a'.repeat(250)}@x.fr`, current_password: PASSWORD }, 'email', 'too_big'],
    ['prénom vide', { first_name: '   ' }, 'first_name', 'too_small'],
    ['nom trop long', { last_name: 'x'.repeat(101) }, 'last_name', 'too_big'],
    ['prénom avec un caractère nul', { first_name: 'A\u0000' }, 'first_name', 'invalid_format'],
    ['nouveau mot de passe de 7 caractères', { new_password: '1234567', current_password: PASSWORD }, 'new_password', 'too_small'],
    ['nouveau mot de passe de 129 caractères', { new_password: 'x'.repeat(129), current_password: PASSWORD }, 'new_password', 'too_big'],
    ['identifiant', { id: 1 }, 'id', 'unknown'],
    ['hachage', { password_hash: 'x' }, 'password_hash', 'unknown'],
    ['date de création', { created_at: '2020-01-01' }, 'created_at', 'unknown'],
    ['nom qui n’est pas un texte', { last_name: 12 }, 'last_name', 'invalid_type'],
  ])('CA-19 : %s → 400, rien ne change', async (_name, payload, field, issue) => {
    const res = await expectRefused(() => patch(payload), 400, 'VALIDATION_ERROR');
    expect(res.json().error.details).toEqual([{ field, issue }]);
  });

  it.each<[string, object | undefined]>([
    ['corps vide', {}], ['uniquement le mot de passe actuel', { current_password: PASSWORD }], ['aucun corps', undefined],
  ])('CA-19 : %s → 400', async (_name, payload) => {
    await expectRefused(() => patch(payload as object), 400, 'VALIDATION_ERROR');
  });

  it('exige un jeton', async () => {
    expect((await app.inject({ method: 'PATCH', url: '/me', payload: { first_name: 'X' } })).statusCode).toBe(401);
  });
});

describe('DELETE /me', () => {
  /** Un utilisateur complet : catégorie, cartes, résumé avec sources et sections, clé LLM. */
  async function fill(user: Session, label: string) {
    const { rows: [category] } = await pool.query(
      'INSERT INTO categories (user_id, name) VALUES ($1, $2) RETURNING id', [user.id, `Catégorie ${label}`]);
    const cardIds: number[] = [];
    for (const position of [0, 1]) {
      const { rows: [card] } = await pool.query(
        `INSERT INTO cards (user_id, category_id, url, domain, title, kind, content)
         VALUES ($1, $2, $3, 'exemple.fr', 'Carte', 'article', 'Texte') RETURNING id`,
        [user.id, category.id, `https://exemple.fr/${label}/${position}`]);
      cardIds.push(card.id);
    }
    const { rows: [generation] } = await pool.query(
      "INSERT INTO generations (user_id, kind, title, provider, model) VALUES ($1, 'course', 'Cours', 'groq', 'm') RETURNING id", [user.id]);
    for (const [position, cardId] of cardIds.entries()) {
      await pool.query('INSERT INTO generation_sources (generation_id, user_id, card_id, position) VALUES ($1, $2, $3, $4)', [generation.id, user.id, cardId, position]);
      await pool.query("INSERT INTO sections (generation_id, position, title, content) VALUES ($1, $2, 'Titre', 'Contenu')", [generation.id, position]);
    }
    const key = await user.request('POST', '/me/llm-keys', { base_url: 'https://llm.exemple.fr/v1', model: 'm', api_key: 'sk-1234567890' });
    expect(key.statusCode).toBe(201);
  }
  const TABLES = ['users', 'categories', 'cards', 'generations', 'generation_sources', 'sections', 'user_llm_keys'];
  const counts = async () => Object.fromEntries(await Promise.all(TABLES.map(async (table) => [table, await count(table)])));

  it('CA-21 : supprime le compte et toutes ses données, rien d’autre', async () => {
    await fill(ana, 'a');
    await fill(tom, 't');
    const before = await counts();
    expect(before).toEqual({ users: 2, categories: 2, cards: 4, generations: 2, generation_sources: 4, sections: 4, user_llm_keys: 2 });

    const res = await ana.request('DELETE', '/me', { password: PASSWORD });
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expect(await counts()).toEqual({ users: 1, categories: 1, cards: 2, generations: 1, generation_sources: 2, sections: 2, user_llm_keys: 1 });
    expect((await pool.query('SELECT email FROM users')).rows).toEqual([{ email: 'tom@exemple.fr' }]);
    // L'autre utilisateur retrouve ses données intactes
    expect((await tom.request('GET', '/cards')).json().cards).toHaveLength(2);
    expect((await tom.request('GET', '/generations')).json().generations).toHaveLength(1);
  });

  it('CA-21 : après la suppression, le jeton et la connexion sont refusés', async () => {
    await ana.request('DELETE', '/me', { password: PASSWORD });
    expect((await ana.request('GET', '/me')).statusCode).toBe(401);
    expect((await login('ana@exemple.fr', PASSWORD)).statusCode).toBe(401);
  });

  it('CA-21 : l’email redevient disponible', async () => {
    await ana.request('DELETE', '/me', { password: PASSWORD });
    const res = await app.inject({
      method: 'POST', url: '/auth/register', payload: { first_name: 'Ana', last_name: 'Bis', email: 'ana@exemple.fr', password: PASSWORD },
    });
    expect(res.statusCode).toBe(201);
  });

  it.each<[string, object | undefined, number, string]>([
    ['mot de passe faux', { password: 'faux-mot-de-passe' }, 403, 'WRONG_PASSWORD'],
    ['mot de passe absent', {}, 400, 'VALIDATION_ERROR'],
    ['aucun corps', undefined, 400, 'VALIDATION_ERROR'],
    ['champ inconnu', { password: PASSWORD, user_id: 1 }, 400, 'VALIDATION_ERROR'],
  ])('CA-22 : %s → refusé, rien n’est supprimé', async (_name, payload, status, code) => {
    await fill(ana, 'a');
    const before = await counts();
    const res = await ana.request('DELETE', '/me', payload);
    expect(res.statusCode).toBe(status);
    expect(res.json().error.code).toBe(code);
    expect(await counts()).toEqual(before);
    expect((await ana.request('GET', '/me')).statusCode).toBe(200);
  });

  it('exige un jeton', async () => {
    expect((await app.inject({ method: 'DELETE', url: '/me', payload: { password: PASSWORD } })).statusCode).toBe(401);
  });
});

describe('génération CA-34 : langue des résumés et des cours', () => {
  it('français par défaut ; remplacée, pour ce compte seulement ; langue inconnue → 400, l’ancienne reste', async () => {
    const user = await createSession(app, 'langue');
    const other = await createSession(app, 'autre');
    const language = async (session: typeof user) => (await session.request('GET', '/me/language')).json();
    expect(await language(user)).toEqual({ language: 'fr' });
    const res = await user.request('PUT', '/me/language', { language: 'es' });
    expect([res.statusCode, res.json()]).toEqual([200, { language: 'es' }]);
    for (const body of [{ language: 'xx' }, {}, { language: 'fr', id: 1 }]) expect((await user.request('PUT', '/me/language', body)).statusCode).toBe(400);
    expect([await language(user), await language(other)]).toEqual([{ language: 'es' }, { language: 'fr' }]);
  });
});
