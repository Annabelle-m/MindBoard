// Tests de la logique du whiteboard (B-05 à B-07, spec docs/specs/whiteboard.md).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import {
  boardErrorMessage, cardColor, countCards, createCategory, deleteCard, deleteCategory, dragPosition, filterCards, GRAY,
  isDrag, kindLabel, listCards, moveCard, overlaps, safeHref, setCardCategory, surfaceSize, tidyPositions, uncategorize, updateCategory, type Card,
} from '../src/lib/board';
import { ApiError, NetworkError } from '../src/lib/api';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const card = (over: Partial<Card> = {}): Card => ({
  id: 1, url: 'https://exemple.fr/a', domain: 'exemple.fr', title: 'A', kind: 'article',
  category_id: null, pos_x: 0, pos_y: 0, created_at: '2026-12-15T09:00:00.000Z', ...over,
});
const categories = [{ id: 3, name: 'BDD', color: '#3366cc', card_count: 1, created_at: '…' }];
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  installFakeChrome({ token: 'jeton' });
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

describe('B-05 · affichage', () => {
  it('CA-1 : GET /cards renvoie les cartes dans l\'ordre de l\'API', async () => {
    const cards = [card({ id: 2 }), card({ id: 1 })];
    fetchMock.mockResolvedValue(json(200, { cards }));
    expect(await listCards()).toEqual(cards);
    expect(fetchMock.mock.calls[0][0]).toBe('https://mindboard-api-a8lr.onrender.com/cards');
  });

  it('CA-1 : couleur de la catégorie, gris si non rangée ou catégorie inconnue', () => {
    expect(cardColor(card({ category_id: 3 }), categories)).toBe('#3366cc');
    expect(cardColor(card({ category_id: null }), categories)).toBe(GRAY);
    expect(cardColor(card({ category_id: 99 }), categories)).toBe(GRAY);
  });

  it('CA-1 : libellé du type', () => {
    expect((['article', 'documentation', 'video', 'post'] as const).map((k) => kindLabel(k))).toEqual(['Article', 'Documentation', 'Vidéo', 'Post']);
  });

  it('CA-1 : la surface couvre la carte la plus éloignée, avec une marge, et au moins la taille minimale', () => {
    expect(surfaceSize([])).toEqual({ width: 2000, height: 1200 });
    expect(surfaceSize([card({ pos_x: 5000, pos_y: 100 }), card({ pos_x: 10, pos_y: 3000 })])).toEqual({ width: 5600, height: 3600 });
  });

  it('lien vers la page : seulement http et https', () => {
    expect(safeHref('https://exemple.fr/a?b=1')).toBe('https://exemple.fr/a?b=1');
    expect(safeHref('http://exemple.fr/')).toBe('http://exemple.fr/');
    expect(safeHref('javascript:alert(1)')).toBeNull();
    expect(safeHref('pas une url')).toBeNull();
  });

  it('CA-6 : suppression → DELETE /cards/:id', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await deleteCard(42);
    expect(fetchMock.mock.calls[0][0]).toBe('https://mindboard-api-a8lr.onrender.com/cards/42');
    expect(fetchMock.mock.calls[0][1].method).toBe('DELETE');
  });

  it('messages d\'erreur', () => {
    expect(boardErrorMessage(new NetworkError())).toBe("Serveur injoignable, vérifiez qu'il est démarré puis réessayez");
    expect(boardErrorMessage(new ApiError(404, 'NOT_FOUND', '…'))).toBe("Cet élément n'existe plus. Rechargez la page.");
    expect(boardErrorMessage(new ApiError(500, 'INTERNAL_ERROR', 'Erreur interne.'))).toBe('Erreur interne.');
  });
});

describe('B-06 · déplacement', () => {
  it('CA-3 : nouvelle position = position de départ + déplacement de la souris, en entiers', () => {
    expect(dragPosition({ pos_x: 100, pos_y: 50 }, { dx: 30.6, dy: -20.2 })).toEqual({ pos_x: 131, pos_y: 30 });
  });

  it('CA-3 : la position reste dans les bornes du contrat (0 à 100 000)', () => {
    expect(dragPosition({ pos_x: 10, pos_y: 10 }, { dx: -500, dy: -50 })).toEqual({ pos_x: 0, pos_y: 0 });
    expect(dragPosition({ pos_x: 99_990, pos_y: 99_990 }, { dx: 500, dy: 500 })).toEqual({ pos_x: 100_000, pos_y: 100_000 });
  });

  it('un petit mouvement (moins de 4 px) est un clic, pas un déplacement', () => {
    expect(isDrag({ dx: 2, dy: -3 })).toBe(false);
    expect(isDrag({ dx: 4, dy: 0 })).toBe(true);
  });

  it('CA-3 : moveCard → PATCH /cards/:id avec pos_x et pos_y seulement', async () => {
    fetchMock.mockResolvedValue(json(200, { card: card({ id: 7, pos_x: 131, pos_y: 30 }) }));
    expect(await moveCard(7, { pos_x: 131, pos_y: 30 })).toMatchObject({ id: 7, pos_x: 131, pos_y: 30 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://mindboard-api-a8lr.onrender.com/cards/7');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ pos_x: 131, pos_y: 30 });
  });
});

describe('B-07 · catégories', () => {
  const cards = [card({ id: 1, category_id: 3 }), card({ id: 2, category_id: null }), card({ id: 3, category_id: 3 }), card({ id: 4, category_id: 5 })];

  it('CA-4 : filtre « toutes », « non rangées » et par catégorie, sans changer l\'ordre', () => {
    expect(filterCards(cards, 'all').map((c) => c.id)).toEqual([1, 2, 3, 4]);
    expect(filterCards(cards, 'none').map((c) => c.id)).toEqual([2]);
    expect(filterCards(cards, 3).map((c) => c.id)).toEqual([1, 3]);
    expect(filterCards(cards, 99)).toEqual([]);
  });

  it('nombre de cartes par filtre', () => {
    expect(countCards(cards)).toEqual({ all: 4, none: 1, byCategory: new Map([[3, 2], [5, 1]]) });
  });

  it('CA-5 : créer → POST /categories avec nom et couleur', async () => {
    fetchMock.mockResolvedValue(json(201, { category: { id: 9, name: 'Web', color: '#3366cc', card_count: 0, created_at: '…' } }));
    expect((await createCategory({ name: 'Web', color: '#3366cc' })).id).toBe(9);
    expect(fetchMock.mock.calls[0][0]).toBe('https://mindboard-api-a8lr.onrender.com/categories');
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ name: 'Web', color: '#3366cc' });
  });

  it('CA-5 : renommer et recolorer → PATCH /categories/:id', async () => {
    fetchMock.mockResolvedValue(json(200, { category: { id: 9, name: 'Front', color: '#ff0000', card_count: 0, created_at: '…' } }));
    await updateCategory(9, { name: 'Front', color: '#ff0000' });
    expect(fetchMock.mock.calls[0][0]).toBe('https://mindboard-api-a8lr.onrender.com/categories/9');
    expect(fetchMock.mock.calls[0][1].method).toBe('PATCH');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ name: 'Front', color: '#ff0000' });
  });

  it('CA-5 : supprimer → DELETE /categories/:id', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await deleteCategory(9);
    expect(fetchMock.mock.calls[0][0]).toBe('https://mindboard-api-a8lr.onrender.com/categories/9');
    expect(fetchMock.mock.calls[0][1].method).toBe('DELETE');
  });

  it('CA-5 : après suppression, les cartes de la catégorie deviennent non rangées et les autres ne changent pas', () => {
    expect(uncategorize(cards, 3).map((c) => [c.id, c.category_id])).toEqual([[1, null], [2, null], [3, null], [4, 5]]);
  });

  it('ranger une carte → PATCH /cards/:id avec category_id (null pour déclasser)', async () => {
    fetchMock.mockResolvedValue(json(200, { card: card({ id: 2, category_id: 3 }) }));
    await setCardCategory(2, 3);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ category_id: 3 });
    fetchMock.mockResolvedValue(json(200, { card: card({ id: 2, category_id: null }) }));
    await setCardCategory(2, null);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ category_id: null });
  });

  it('messages : nom déjà pris (409), nom ou couleur invalide (400)', () => {
    expect(boardErrorMessage(new ApiError(409, 'CATEGORY_EXISTS', '…'))).toBe('Une catégorie porte déjà ce nom.');
    expect(boardErrorMessage(new ApiError(400, 'VALIDATION_ERROR', '…', [{ field: 'name', issue: 'too_big' }])))
      .toBe('Le nom doit faire de 1 à 50 caractères.');
    expect(boardErrorMessage(new ApiError(400, 'VALIDATION_ERROR', '…', [{ field: 'color', issue: 'invalid_format' }])))
      .toBe('La couleur doit être au format #rrggbb.');
  });
});

describe('CA-10 : rangement automatique', () => {
  const web = { id: 7, name: 'Web', color: '#3366cc', card_count: 0, created_at: '2026-12-15T09:00:00.000Z' };
  const at = (day: number) => `2026-12-${String(day).padStart(2, '0')}T09:00:00.000Z`;

  it('une colonne par catégorie utilisée, récentes en haut, non rangées à la fin', () => {
    const cards = [card({ id: 1, created_at: at(1) }), card({ id: 2, category_id: 7, created_at: at(2) }), card({ id: 3, category_id: 7, created_at: at(3) })];
    expect([...tidyPositions(cards, [{ ...web, id: 6, name: 'Vide' }, web])]).toEqual([
      [3, { pos_x: 0, pos_y: 0 }], [2, { pos_x: 0, pos_y: 240 }], [1, { pos_x: 264, pos_y: 0 }],
    ]);
  });
  it('signale les cartes empilées, pas celles qui sont espacées', () => {
    expect(overlaps([card({ id: 1 }), card({ id: 2 })])).toBe(true);
    expect(overlaps([card({ id: 1 }), card({ id: 2, pos_x: 264 })])).toBe(false);
  });
});
