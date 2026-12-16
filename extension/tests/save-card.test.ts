// Tests de l'enregistrement d'une page depuis le popup (B-04).
// Specs : docs/specs/popup.md (CA-2 à CA-4, CA-8) et docs/specs/cartes.md (CA-12).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { cardLink, libraryLink, listCategories, saveCard, saveErrorMessage } from '../src/lib/save-card';
import { ApiError, NetworkError } from '../src/lib/api';
import { UnsupportedPageError } from '../src/lib/extract';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const rejection = (p: Promise<unknown>): Promise<any> =>
  p.then(() => { throw new Error('aucune erreur levée'); }, (e) => e);

const page = { url: 'https://exemple.fr/article#intro', title: 'Un article', kind: 'article' as const, content: 'Texte.' };
const card = { id: 42, url: 'https://exemple.fr/article', domain: 'exemple.fr', title: 'Un article', kind: 'documentation', category_id: 3, pos_x: 0, pos_y: 0, created_at: '…', content: 'Texte.' };
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  installFakeChrome({ token: 'jeton' });
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

describe('saveCard', () => {
  it('CA-2 : page nouvelle → POST /cards avec le type choisi et la catégorie, résultat « enregistré »', async () => {
    fetchMock.mockResolvedValue(json(201, { card }));
    expect(await saveCard(page, { kind: 'documentation', categoryId: 3 })).toEqual({ status: 'saved', cardId: 42 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://mindboard-api-a8lr.onrender.com/cards');
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer jeton');
    expect(JSON.parse(init.body)).toEqual({ url: page.url, title: 'Un article', kind: 'documentation', content: 'Texte.', category_id: 3 });
  });

  it('CA-2 : sans catégorie choisie, category_id n\'est pas envoyé', async () => {
    fetchMock.mockResolvedValue(json(201, { card: { ...card, category_id: null } }));
    await saveCard(page, { kind: 'article', categoryId: null });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ url: page.url, title: 'Un article', kind: 'article', content: 'Texte.' });
  });

  it('CA-3 : page déjà enregistrée (409) → résultat « déjà enregistrée » avec la carte existante', async () => {
    fetchMock.mockResolvedValue(json(409, { error: { code: 'CARD_EXISTS', message: 'Cette page est déjà enregistrée.', details: { card_id: 17 } } }));
    expect(await saveCard(page, { kind: 'article', categoryId: null })).toEqual({ status: 'exists', cardId: 17 });
  });

  it('CA-4 : domaine bloqué (422) → erreur avec message dédié', async () => {
    fetchMock.mockResolvedValue(json(422, { error: { code: 'DOMAIN_BLOCKED', message: 'Ce site n’autorise pas la réutilisation de son contenu.' } }));
    const err = await rejection(saveCard({ ...page, url: 'https://fr.linkedin.com/posts/x' }, { kind: 'post', categoryId: null }));
    expect(saveErrorMessage(err)).toBe("Ce site est bloqué : son contenu ne peut pas être enregistré.");
  });
});

describe('Messages', () => {
  it('CA-4 : page non prise en charge', () => {
    expect(saveErrorMessage(new UnsupportedPageError())).toBe("Page non prise en charge : impossible d'en lire le contenu.");
  });

  it('CA-4 : API injoignable', () => {
    expect(saveErrorMessage(new NetworkError())).toBe("Serveur injoignable, vérifiez qu'il est démarré puis réessayez");
  });

  it('413 : page trop volumineuse', () => {
    expect(saveErrorMessage(new ApiError(413, 'PAYLOAD_TOO_LARGE', '…'))).toBe('Page trop volumineuse pour être enregistrée.');
  });

  it('404 : catégorie supprimée entre-temps', () => {
    expect(saveErrorMessage(new ApiError(404, 'NOT_FOUND', '…'))).toBe("La catégorie choisie n'existe plus. Rouvrez le popup.");
  });

  it('autre erreur de l\'API → message de l\'API', () => {
    expect(saveErrorMessage(new ApiError(500, 'INTERNAL_ERROR', 'Erreur interne.'))).toBe('Erreur interne.');
  });
});

describe('Catégories et lien', () => {
  it('liste des catégories : GET /categories, dans l\'ordre reçu (trié par nom par l\'API)', async () => {
    const categories = [{ id: 2, name: 'Bases de données', color: '#3366cc', card_count: 1, created_at: '…' }, { id: 1, name: 'Web', color: '#6b7280', card_count: 0, created_at: '…' }];
    fetchMock.mockResolvedValue(json(200, { categories }));
    expect(await listCategories()).toEqual(categories);
    expect(fetchMock.mock.calls[0][0]).toBe('https://mindboard-api-a8lr.onrender.com/categories');
  });

  it('CA-2, CA-3 : lien vers la carte dans le whiteboard', () => {
    expect(cardLink(42)).toBe('whiteboard.html?card=42');
  });

  it('CA-10 : lien vers l’article dans la bibliothèque', () => {
    expect(libraryLink(42)).toBe('library.html?card=42');
  });
});

describe('extraction CA-10 : vidéo déjà enregistrée', () => {
  const exists = () => json(409, { error: { code: 'CARD_EXISTS', message: 'Cette page est déjà enregistrée.', details: { card_id: 17 } } });
  const video = { ...page, kind: 'video' as const, content: 'Titre\n\nTranscription de la vidéo :\nBonjour.' };

  it('avec sa transcription → la carte existante est complétée', async () => {
    fetchMock.mockResolvedValueOnce(exists()).mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await saveCard({ ...video, transcript: true }, { kind: 'video', categoryId: null })).toEqual({ status: 'exists', cardId: 17 });
    const [url, init] = fetchMock.mock.calls[1];
    expect([init.method, url]).toEqual(['PUT', 'https://mindboard-api-a8lr.onrender.com/cards/17/content']);
    expect(JSON.parse(init.body)).toEqual({ content: video.content });
  });

  it('sans transcription → la carte n’est pas touchée', async () => {
    fetchMock.mockResolvedValueOnce(exists());
    await saveCard(video, { kind: 'video', categoryId: null });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
