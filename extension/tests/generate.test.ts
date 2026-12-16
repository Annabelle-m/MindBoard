// Tests de « Résumer » et « Cours » depuis le popup (B-08).
// Specs : docs/specs/popup.md (CA-5 à CA-7) et docs/specs/generation.md (CA-15).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { createRunner, generateErrorMessage, generateFromPage, generationLink, withKeepAlive } from '../src/lib/generate';
import { ApiError, NetworkError } from '../src/lib/api';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const page = { url: 'https://exemple.fr/a', title: 'A', kind: 'article' as const, content: 'Texte.' };
const generation = { id: 5, kind: 'summary', title: 'Résumé', provider: 'gemini', model: 'm', created_at: '…', sources: [], sections: [] };
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  installFakeChrome({ token: 'jeton' });
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.useRealTimers());

describe('generateFromPage', () => {
  it('CA-5 : page non enregistrée → la carte est créée, puis la génération avec cette carte', async () => {
    fetchMock.mockResolvedValueOnce(json(201, { card: { id: 42 } })).mockResolvedValueOnce(json(201, { generation }));
    expect(await generateFromPage(page, { kind: 'summary', cardKind: 'documentation', categoryId: 3 })).toEqual({ generationId: 5, cardId: 42 });
    expect(fetchMock.mock.calls.map((c) => [c[0], c[1].method])).toEqual([
      ['https://mindboard-api-a8lr.onrender.com/cards', 'POST'],
      ['https://mindboard-api-a8lr.onrender.com/generations', 'POST'],
    ]);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ kind: 'documentation', category_id: 3 });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ kind: 'summary', card_ids: [42] });
  });

  it('CA-5 : page déjà enregistrée (409) → aucune nouvelle carte, la carte existante sert de source', async () => {
    fetchMock
      .mockResolvedValueOnce(json(409, { error: { code: 'CARD_EXISTS', message: '…', details: { card_id: 17 } } }))
      .mockResolvedValueOnce(json(201, { generation }));
    expect(await generateFromPage(page, { kind: 'course', cardKind: 'article', categoryId: null })).toEqual({ generationId: 5, cardId: 17 });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ kind: 'course', card_ids: [17] });
  });

  it('CA-7 : 503 → « Les services d\'IA sont indisponibles, réessayez plus tard »', async () => {
    fetchMock
      .mockResolvedValueOnce(json(201, { card: { id: 42 } }))
      .mockResolvedValueOnce(json(503, { error: { code: 'LLM_UNAVAILABLE', message: '…' } }));
    const err = await generateFromPage(page, { kind: 'summary', cardKind: 'article', categoryId: null }).catch((e) => e);
    expect(generateErrorMessage(err)).toBe("Les services d'IA sont indisponibles, réessayez plus tard");
  });

  it('autres erreurs : mêmes messages que l\'enregistrement', () => {
    expect(generateErrorMessage(new NetworkError())).toBe("Serveur injoignable, vérifiez qu'il est démarré puis réessayez");
    expect(generateErrorMessage(new ApiError(422, 'DOMAIN_BLOCKED', '…'))).toBe('Ce site est bloqué : son contenu ne peut pas être enregistré.');
  });

  it('lien vers la génération', () => {
    expect(generationLink(5)).toBe('generation.html?id=5');
  });
});

describe('withKeepAlive', () => {
  it('appelle une API de l\'extension toutes les 20 s pendant l\'attente, puis s\'arrête', async () => {
    vi.useFakeTimers();
    const ping = vi.fn().mockResolvedValue({});
    (globalThis as any).chrome.runtime = { getPlatformInfo: ping };
    let finish!: (v: string) => void;
    const result = withKeepAlive(new Promise<string>((r) => (finish = r)));
    await vi.advanceTimersByTimeAsync(65_000);
    expect(ping).toHaveBeenCalledTimes(3);
    finish('fini');
    expect(await result).toBe('fini');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ping).toHaveBeenCalledTimes(3);
  });
});

describe('createRunner (arrière-plan)', () => {
  const request = { page, kind: 'summary' as const, cardKind: 'article' as const, categoryId: null };

  it('CA-6 : un deuxième clic pendant la génération n\'envoie rien', async () => {
    let release!: () => void;
    const generate = vi.fn(() => new Promise<{ generationId: number; cardId: number }>((r) => (release = () => r({ generationId: 5, cardId: 1 }))));
    const openTab = vi.fn();
    const runner = createRunner({ generate, openTab });
    const first = runner.start(request);
    expect(runner.busy(page.url)).toBe('summary');
    expect(await runner.start({ ...request, kind: 'course' })).toEqual({ status: 'busy' });
    release();
    expect(await first).toEqual({ status: 'done', generationId: 5 });
    expect(generate).toHaveBeenCalledTimes(1);
    expect(runner.busy(page.url)).toBeNull();
  });

  it('à la fin, ouvre la génération dans un onglet', async () => {
    const openTab = vi.fn();
    const runner = createRunner({ generate: async () => ({ generationId: 9, cardId: 1 }), openTab });
    await runner.start(request);
    expect(openTab).toHaveBeenCalledWith('generation.html?id=9');
  });

  it('échec : message renvoyé, aucun onglet, la page n\'est plus marquée en cours', async () => {
    const openTab = vi.fn();
    const runner = createRunner({ generate: async () => { throw new ApiError(503, 'LLM_UNAVAILABLE', '…'); }, openTab });
    expect(await runner.start(request)).toEqual({ status: 'error', message: "Les services d'IA sont indisponibles, réessayez plus tard" });
    expect(openTab).not.toHaveBeenCalled();
    expect(runner.busy(page.url)).toBeNull();
  });
});
