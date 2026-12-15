// Tests de la logique du whiteboard (B-05 à B-07, spec docs/specs/whiteboard.md).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import {
  boardErrorMessage, cardColor, deleteCard, dragPosition, GRAY, isDrag, kindLabel, listCards, moveCard, safeHref,
  surfaceSize, type Card,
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
    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:3000/cards');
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
    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:3000/cards/42');
    expect(fetchMock.mock.calls[0][1].method).toBe('DELETE');
  });

  it('messages d\'erreur', () => {
    expect(boardErrorMessage(new NetworkError())).toBe("Serveur injoignable, vérifiez l'URL de l'API dans les options");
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
    expect(url).toBe('http://localhost:3000/cards/7');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ pos_x: 131, pos_y: 30 });
  });
});
