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
  for (const table of ['generations', 'cards', 'categories']) await pool.query(`DELETE FROM ${table}`);
});
afterAll(async () => {
  await app.close();
  await pool.end();
});

const article = { url: 'https://exemple.fr/article', title: 'Un article', kind: 'article', content: 'Texte de la page.' };

type Response = Awaited<ReturnType<Session['request']>>;
const createCard = async (user: Session, change: object = {}) => {
  const res = await user.request('POST', '/cards', { ...article, ...change });
  expect(res.statusCode).toBe(201);
  return res.json().card;
};
const createCategory = async (user: Session, name = 'Veille'): Promise<number> =>
  (await pool.query('INSERT INTO categories (user_id, name) VALUES ($1, $2) RETURNING id', [user.id, name])).rows[0].id;
const allCards = async () => (await pool.query('SELECT * FROM cards ORDER BY id')).rows;

/** Vérifie un refus et que la table des cartes est strictement inchangée (CA-8). */
async function expectRefused(send: () => Promise<Response>, status: number, code: string) {
  const before = await allCards();
  const res = await send();
  expect(res.statusCode).toBe(status);
  expect(res.json().error.code).toBe(code);
  expect(await allCards()).toEqual(before);
  return res;
}

it.each([
  ['GET', '/cards'], ['POST', '/cards'], ['GET', '/cards/1'], ['PATCH', '/cards/1'], ['DELETE', '/cards/1'],
] as const)('%s %s exige un jeton', async (method, url) => {
  expect((await app.inject({ method, url })).statusCode).toBe(401);
});

describe('POST /cards', () => {
  it('CA-1 : crée la carte, URL normalisée et domaine calculé', async () => {
    const category_id = await createCategory(ana);
    const sent = { title: '  Un article ', kind: 'post', content: ' Texte\nbrut ', category_id, pos_x: 40, pos_y: 80 };
    const res = await ana.request('POST', '/cards', { ...sent, url: 'HTTPS://WWW.Exemple.fr/Article?Page=2#intro' });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({
      card: {
        ...sent, title: 'Un article', id: expect.any(Number),
        url: 'https://www.exemple.fr/Article?Page=2', domain: 'www.exemple.fr', created_at: expect.any(String),
      },
    });
  });

  it('CA-1 : sans catégorie ni position, carte non rangée en 0, 0', async () => {
    expect(await createCard(ana)).toMatchObject({ category_id: null, pos_x: 0, pos_y: 0 });
  });

  it.each(['linkedin.com', 'fr.linkedin.com', 'LinkedIn.com', 'linkedin.com.', 'linkedin.com:8080'])(
    'CA-2 : %s → 422', async (host) => {
      await expectRefused(
        () => ana.request('POST', '/cards', { ...article, url: `https://${host}/posts/1` }), 422, 'DOMAIN_BLOCKED');
    });

  it.each(['notlinkedin.com', 'linkedin.com.exemple.fr'])('CA-2 : %s est accepté', async (host) => {
    await createCard(ana, { url: `https://${host}/` });
  });

  it('CA-3 : même URL, fragment différent → 409 avec la carte existante', async () => {
    await createCard(ana, { url: 'https://exemple.fr/autre' });
    const card = await createCard(ana, { url: `${article.url}#debut` });
    const res = await expectRefused(
      () => ana.request('POST', '/cards', { ...article, url: `${article.url}#fin` }), 409, 'CARD_EXISTS');
    expect(res.json().error.details).toEqual({ card_id: card.id });
  });

  it('CA-3 : deux utilisateurs peuvent enregistrer la même URL', async () => {
    await createCard(ana);
    await createCard(tom);
  });

  it('CA-4 : 100 000 caractères passent, un de plus → 413', async () => {
    await createCard(ana, { content: 'é'.repeat(100_000) });
    // 3 octets par caractère : environ 300 Ko
    await createCard(ana, { url: 'https://exemple.fr/japonais', content: '日'.repeat(100_000) });
    await expectRefused(
      () => ana.request('POST', '/cards', { ...article, url: 'https://exemple.fr/long', content: 'x'.repeat(100_001) }),
      413, 'PAYLOAD_TOO_LARGE');
  });

  it.each([
    ['URL ftp', { url: 'ftp://exemple.fr/f' }, 'url', 'invalid_format'],
    ['URL javascript', { url: 'javascript:alert(1)' }, 'url', 'invalid_format'],
    ['URL illisible', { url: 'exemple' }, 'url', 'invalid_format'],
    ['hôte IPv6', { url: 'http://[::1]/' }, 'url', 'invalid_format'],
    ['hôte avec un souligné', { url: 'https://a_b.exemple.fr/' }, 'url', 'invalid_format'],
    ['URL trop longue', { url: `https://exemple.fr/${'a'.repeat(2048)}` }, 'url', 'too_big'],
    ['URL trop longue une fois encodée', { url: `https://exemple.fr/${'é'.repeat(1000)}` }, 'url', 'too_big'],
    ['URL absente', { url: undefined }, 'url', 'required'],
    ['type inconnu', { kind: 'podcast' }, 'kind', 'invalid_value'],
    ['titre vide', { title: '  ' }, 'title', 'too_small'],
    ['titre trop long', { title: 'x'.repeat(301) }, 'title', 'too_big'],
    ['contenu vide', { content: '' }, 'content', 'too_small'],
    ['contenu avec un caractère nul', { content: 'a\u0000b' }, 'content', 'invalid_format'],
    ['position négative', { pos_x: -1 }, 'pos_x', 'too_small'],
    ['position trop grande', { pos_y: 100_001 }, 'pos_y', 'too_big'],
    ['position non entière', { pos_x: 1.5 }, 'pos_x', 'invalid_type'],
    ['catégorie en texte', { category_id: '1' }, 'category_id', 'invalid_type'],
    ['champ inconnu', { user_id: 1 }, 'user_id', 'unknown'],
  ])('CA-5 : %s → 400', async (_name, change, field, issue) => {
    const res = await expectRefused(
      () => ana.request('POST', '/cards', { ...article, ...change }), 400, 'VALIDATION_ERROR');
    expect(res.json().error.details).toEqual([{ field, issue }]);
  });

  it('CA-6 : catégorie d’un autre utilisateur ou inexistante → 404', async () => {
    const category_id = await createCategory(tom);
    await expectRefused(() => ana.request('POST', '/cards', { ...article, category_id }), 404, 'NOT_FOUND');
    await expectRefused(() => ana.request('POST', '/cards', { ...article, category_id: 999_999 }), 404, 'NOT_FOUND');
  });
});

describe('GET /cards', () => {
  it('CA-9 : seulement les cartes de l’utilisateur, dans l’ordre de création, sans contenu', async () => {
    const first = await createCard(ana, { url: 'https://exemple.fr/z', title: 'Z' });
    await createCard(tom);
    const second = await createCard(ana, { url: 'https://exemple.fr/a', title: 'A' });
    // Une modification ne change pas l'ordre
    await ana.request('PATCH', `/cards/${first.id}`, { pos_x: 5 });

    const { cards } = (await ana.request('GET', '/cards')).json();
    const { content: _first, ...firstSummary } = first;
    const { content: _second, ...secondSummary } = second;
    expect(cards).toEqual([{ ...firstSummary, pos_x: 5 }, secondSummary]);
  });

  it('CA-9 : filtre par catégorie et cartes non rangées', async () => {
    const category_id = await createCategory(ana);
    const filed = await createCard(ana, { url: 'https://exemple.fr/1', category_id });
    const unfiled = await createCard(ana, { url: 'https://exemple.fr/2' });
    const ids = async (query: string) =>
      (await ana.request('GET', `/cards${query}`)).json().cards.map((card: { id: number }) => card.id);
    expect(await ids('')).toEqual([filed.id, unfiled.id]);
    expect(await ids(`?category_id=${category_id}`)).toEqual([filed.id]);
    expect(await ids('?category_id=none')).toEqual([unfiled.id]);
    expect(await ids('?category_id=999999')).toEqual([]);
  });

  it.each(['?category_id=abc', '?category_id=', '?category_id=1&category_id=2', '?categorie=1'])(
    'filtre invalide %s → 400', async (query) => {
      expect((await ana.request('GET', `/cards${query}`)).statusCode).toBe(400);
    });
});

describe('GET, PATCH et DELETE /cards/:id', () => {
  it('lit une carte avec son contenu', async () => {
    const card = await createCard(ana);
    const res = await ana.request('GET', `/cards/${card.id}`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ card });
  });

  it('CA-10 : modifie seulement les champs envoyés', async () => {
    const category_id = await createCategory(ana);
    const { content, ...card } = await createCard(ana, { category_id, pos_x: 10, pos_y: 20 });

    const moved = await ana.request('PATCH', `/cards/${card.id}`, { pos_x: 0, pos_y: 300 });
    expect(moved.statusCode).toBe(200);
    expect(moved.json()).toEqual({ card: { ...card, pos_x: 0, pos_y: 300 } });

    const unfiled = await ana.request('PATCH', `/cards/${card.id}`, { category_id: null, title: 'Nouveau', kind: 'video' });
    const expected = { ...card, pos_x: 0, pos_y: 300, category_id: null, title: 'Nouveau', kind: 'video' };
    expect(unfiled.json()).toEqual({ card: expected });
    expect((await ana.request('GET', `/cards/${card.id}`)).json()).toEqual({ card: { ...expected, content } });
  });

  it.each([
    ['aucun champ', {}], ['URL', { url: 'https://exemple.fr/x' }], ['contenu', { content: 'x' }],
    ['titre vide', { title: '' }], ['type null', { kind: null }], ['position négative', { pos_y: -1 }],
  ])('CA-5 : modification refusée (%s) → 400', async (_name, change) => {
    const card = await createCard(ana);
    await expectRefused(() => ana.request('PATCH', `/cards/${card.id}`, change), 400, 'VALIDATION_ERROR');
  });

  it('CA-6 : ranger sa carte dans la catégorie d’un autre → 404', async () => {
    const card = await createCard(ana);
    const category_id = await createCategory(tom);
    await expectRefused(() => ana.request('PATCH', `/cards/${card.id}`, { category_id }), 404, 'NOT_FOUND');
  });

  it('CA-7 : la carte d’un autre répond comme une carte absente, et ne change pas', async () => {
    const card = await createCard(tom);
    for (const [method, payload] of [['GET'], ['PATCH', { title: 'Pirate' }], ['DELETE']] as const) {
      const foreign = await expectRefused(() => ana.request(method, `/cards/${card.id}`, payload), 404, 'NOT_FOUND');
      const missing = await ana.request(method, '/cards/999999', payload);
      expect(missing.statusCode).toBe(404);
      expect(foreign.body).toBe(missing.body);
    }
  });

  it.each(['abc', '1.5', '-1', '99999999999999999999'])('identifiant « %s » → 400', async (id) => {
    expect((await ana.request('GET', `/cards/${id}`)).statusCode).toBe(400);
  });

  it('CA-11 : supprime la carte ; la génération reste, avec ses autres sources', async () => {
    const kept = await createCard(ana, { url: 'https://exemple.fr/gardee' });
    const removed = await createCard(ana, { url: 'https://exemple.fr/supprimee' });
    const { rows: [generation] } = await pool.query(
      "INSERT INTO generations (user_id, kind, title, provider, model) VALUES ($1, 'summary', 'R', 'groq', 'm') RETURNING id",
      [ana.id]);
    for (const [position, card] of [removed, kept].entries()) {
      await pool.query('INSERT INTO generation_sources (generation_id, user_id, card_id, position) VALUES ($1, $2, $3, $4)',
        [generation.id, ana.id, card.id, position]);
    }

    const res = await ana.request('DELETE', `/cards/${removed.id}`);
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expect((await ana.request('GET', `/cards/${removed.id}`)).statusCode).toBe(404);
    expect((await pool.query('SELECT id FROM generations')).rows).toEqual([{ id: generation.id }]);
    expect((await pool.query('SELECT card_id, position FROM generation_sources')).rows).toEqual([{ card_id: kept.id, position: 1 }]);
  });
});

describe('PUT /cards/:id/content', () => {
  const put = (user: Session, id: number, content: unknown) => user.request('PUT', `/cards/${id}/content`, { content });
  const read = async (user: Session, id: number) => (await user.request('GET', `/cards/${id}`)).json().card;

  it('CA-15 : remplace le contenu, et lui seul', async () => {
    const before = await createCard(ana, { content: 'Description.' });
    expect((await put(ana, before.id, 'Transcription de la vidéo.')).statusCode).toBe(204);
    expect(await read(ana, before.id)).toEqual({ ...before, content: 'Transcription de la vidéo.' });
  });

  it.each([['vide', '', 400], ['absent', undefined, 400], ['trop long', 'x'.repeat(100_001), 413]])('CA-15 : contenu %s → refus, carte inchangée', async (_name, content, status) => {
    const { id } = await createCard(ana, { content: 'Avant.' });
    expect((await put(ana, id, content)).statusCode).toBe(status);
    expect((await read(ana, id)).content).toBe('Avant.');
  });

  it('CA-15 : carte d’un autre ou absente → 404, rien ne change', async () => {
    const { id } = await createCard(tom, { content: 'À Tom.' });
    expect((await put(ana, id, 'Piraté')).statusCode).toBe(404);
    expect((await put(ana, 999_999_999, 'x')).statusCode).toBe(404);
    expect((await read(tom, id)).content).toBe('À Tom.');
  });
});

describe('CA-16 : place d’une nouvelle carte', () => {
  const add = async (user: Session, n: number, change: object = {}) => {
    const { id, pos_x, pos_y } = await createCard(user, { url: `https://exemple.fr/place-${n}`, ...change });
    return { id, at: [pos_x, pos_y] };
  };

  it('quatre par ligne, puis la ligne suivante', async () => {
    const places = [];
    for (let n = 0; n < 6; n++) places.push((await add(ana, n)).at);
    expect(places).toEqual([[0, 0], [264, 0], [528, 0], [792, 0], [0, 240], [264, 240]]);
  });

  it('évite une carte déplacée librement, et reprend la place d’une carte supprimée', async () => {
    const first = await add(ana, 1, { pos_x: 150, pos_y: 100 }); // recouvre les places 1 et 2 des deux premières lignes
    expect((await add(ana, 2)).at).toEqual([528, 0]);
    await ana.request('DELETE', `/cards/${first.id}`);
    expect((await add(ana, 3)).at).toEqual([0, 0]);
  });

  it('les cartes d’un autre ne comptent pas, et une position envoyée est respectée', async () => {
    await add(tom, 1);
    expect((await add(ana, 1)).at).toEqual([0, 0]);
    expect((await add(ana, 2, { pos_x: 10, pos_y: 10 })).at).toEqual([10, 10]);
  });
});
