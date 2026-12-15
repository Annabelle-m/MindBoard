import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { createPool } from '../src/db.ts';
import { testConfig } from './helpers/db.ts';
import { createSession, type Session } from './helpers/session.ts';

const { database, jwtSecret, llmEncryptionKey } = testConfig();
const pool = createPool(database);
const app = buildApp({ pool, jwtSecret, llmEncryptionKey });
let ana: Session;
let tom: Session;

beforeAll(async () => {
  ana = await createSession(app, 'ana');
  tom = await createSession(app, 'tom');
});
beforeEach(async () => {
  for (const table of ['cards', 'categories']) await pool.query(`DELETE FROM ${table}`);
});
afterAll(async () => {
  await app.close();
  await pool.end();
});

type Response = Awaited<ReturnType<Session['request']>>;
const createCategory = async (user: Session, name = 'Veille', color = '#3366cc') => {
  const res = await user.request('POST', '/categories', { name, color });
  expect(res.statusCode).toBe(201);
  return res.json().category;
};
const createCard = async (user: Session, path: string, category_id: number | null = null) => {
  const res = await user.request('POST', '/cards', {
    url: `https://exemple.fr/${path}`, title: path, kind: 'article', content: 'Texte', category_id,
  });
  expect(res.statusCode).toBe(201);
  return res.json().card;
};
const list = async (user: Session) => (await user.request('GET', '/categories')).json().categories;
const snapshot = async () => ({
  categories: (await pool.query('SELECT * FROM categories ORDER BY id')).rows,
  cards: (await pool.query('SELECT * FROM cards ORDER BY id')).rows,
});

/** Vérifie un refus, et que ni les catégories ni les cartes n'ont changé. */
async function expectRefused(send: () => Promise<Response>, status: number, code: string) {
  const before = await snapshot();
  const res = await send();
  expect(res.statusCode).toBe(status);
  expect(res.json().error.code).toBe(code);
  expect(await snapshot()).toEqual(before);
  return res;
}

it.each([
  ['GET', '/categories'], ['POST', '/categories'], ['PATCH', '/categories/1'], ['DELETE', '/categories/1'],
] as const)('%s %s exige un jeton', async (method, url) => {
  expect((await app.inject({ method, url })).statusCode).toBe(401);
});

const invalidFields: [string, object, string, string][] = [
  ['nom vide', { name: '  ' }, 'name', 'too_small'],
  ['nom de 51 caractères', { name: 'x'.repeat(51) }, 'name', 'too_big'],
  ['nom null', { name: null }, 'name', 'invalid_type'],
  ['couleur par son nom', { color: 'red' }, 'color', 'invalid_format'],
  ['couleur courte', { color: '#36c' }, 'color', 'invalid_format'],
  ['couleur hors hexadécimal', { color: '#3366cg' }, 'color', 'invalid_format'],
  ['couleur suivie d’un saut de ligne', { color: '#3366cc\n' }, 'color', 'invalid_format'],
  ['champ inconnu', { user_id: 1 }, 'user_id', 'unknown'],
];

describe('POST /categories', () => {
  it('CA-1 : crée la catégorie, espaces retirés et couleur en minuscules', async () => {
    const res = await ana.request('POST', '/categories', { name: ' Bases de données ', color: '#3366CC' });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({
      category: {
        id: expect.any(Number), name: 'Bases de données', color: '#3366cc', card_count: 0, created_at: expect.any(String),
      },
    });
  });

  it('CA-1 : sans couleur, #6b7280', async () => {
    const res = await ana.request('POST', '/categories', { name: 'Veille' });
    expect(res.json().category.color).toBe('#6b7280');
  });

  it('CA-2 : nom déjà pris → 409, mais un autre utilisateur peut l’utiliser', async () => {
    await createCategory(ana);
    await expectRefused(() => ana.request('POST', '/categories', { name: ' Veille' }), 409, 'CATEGORY_EXISTS');
    await createCategory(tom);
  });

  it.each([...invalidFields, ['nom absent', { name: undefined }, 'name', 'required'] as const])(
    'CA-3 : %s → 400', async (_name, change, field, issue) => {
      const res = await expectRefused(
        () => ana.request('POST', '/categories', { name: 'Veille', ...change }), 400, 'VALIDATION_ERROR');
      expect(res.json().error.details).toEqual([{ field, issue }]);
    });
});

describe('GET /categories', () => {
  it('CA-4 : celles de l’utilisateur, triées par nom, avec le nombre exact de cartes', async () => {
    const zoo = await createCategory(ana, 'Zoologie');
    const ecole = await createCategory(ana, 'école');
    const art = await createCategory(ana, 'Art');
    const foreign = await createCategory(tom, 'Art');
    await createCard(ana, '1', zoo.id);
    await createCard(ana, '2', zoo.id);
    await createCard(ana, '3', art.id);
    await createCard(ana, '4');
    await createCard(tom, '1', foreign.id);

    expect(await list(ana)).toEqual([{ ...art, card_count: 1 }, ecole, { ...zoo, card_count: 2 }]);
  });

  it('CA-4 : liste vide sans catégorie', async () => {
    expect(await list(ana)).toEqual([]);
  });
});

describe('PATCH /categories/:id', () => {
  it('CA-5 : modifie seulement les champs envoyés et garde le nombre de cartes', async () => {
    const category = await createCategory(ana);
    await createCard(ana, '1', category.id);

    const renamed = await ana.request('PATCH', `/categories/${category.id}`, { name: 'Lecture' });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json()).toEqual({ category: { ...category, name: 'Lecture', card_count: 1 } });

    const recolored = await ana.request('PATCH', `/categories/${category.id}`, { color: '#FF0000' });
    const expected = { ...category, name: 'Lecture', color: '#ff0000', card_count: 1 };
    expect(recolored.json()).toEqual({ category: expected });
    expect(await list(ana)).toEqual([expected]);
  });

  it('CA-5 : renommer vers un nom déjà pris → 409 ; garder son propre nom → 200', async () => {
    await createCategory(ana, 'Lecture');
    const category = await createCategory(ana, 'Veille');
    const url = `/categories/${category.id}`;
    await expectRefused(() => ana.request('PATCH', url, { name: 'Lecture' }), 409, 'CATEGORY_EXISTS');
    expect((await ana.request('PATCH', url, { name: 'Veille', color: '#000000' })).statusCode).toBe(200);
  });

  it.each<[string, object]>([...invalidFields.map(([label, change]): [string, object] => [label, change]), ['aucun champ', {}]])('CA-3 : %s → 400', async (_name, change) => {
    const category = await createCategory(ana);
    await expectRefused(() => ana.request('PATCH', `/categories/${category.id}`, change), 400, 'VALIDATION_ERROR');
  });
});

describe('DELETE /categories/:id', () => {
  it('CA-6 : ses cartes restent, non rangées ; les autres cartes ne changent pas', async () => {
    const removed = await createCategory(ana, 'Supprimée');
    const kept = await createCategory(ana, 'Gardée');
    const unfiled = await createCard(ana, '1', removed.id);
    const filed = await createCard(ana, '2', kept.id);

    const res = await ana.request('DELETE', `/categories/${removed.id}`);
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expect(await list(ana)).toEqual([{ ...kept, card_count: 1 }]);
    const { cards } = (await ana.request('GET', '/cards')).json();
    const { content: _a, ...first } = unfiled;
    const { content: _b, ...second } = filed;
    expect(cards).toEqual([{ ...first, category_id: null }, second]);
  });
});

describe('CA-7 : catégorie d’un autre utilisateur', () => {
  it('répond comme une catégorie absente, et ne change pas', async () => {
    const category = await createCategory(tom);
    await createCard(tom, '1', category.id);
    for (const [method, payload] of [['PATCH', { name: 'Pirate' }], ['DELETE']] as const) {
      const foreign = await expectRefused(() => ana.request(method, `/categories/${category.id}`, payload), 404, 'NOT_FOUND');
      const missing = await ana.request(method, '/categories/999999', payload);
      expect(missing.statusCode).toBe(404);
      expect(foreign.body).toBe(missing.body);
    }
  });

  it('identifiant invalide → 400', async () => {
    expect((await ana.request('DELETE', '/categories/abc')).statusCode).toBe(400);
  });
});
