// @vitest-environment jsdom
// Clé API de l'utilisateur à court de crédits (spec docs/specs/cle-api.md, CA-18 et CA-19).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { api, ApiError } from '../src/lib/api';
import { generateErrorMessage } from '../src/lib/generate';
import { watchUserKeyWarning } from '../src/lib/llm-warning';
import { recommendationErrorMessage } from '../src/lib/recommendations';
import { USER_KEY_EXHAUSTED_KEY } from '../src/lib/storage';

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

let store: Record<string, unknown>;
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  document.body.replaceChildren();
  store = installFakeChrome({ token: 'jeton' });
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

describe('CA-18 : clé de l’utilisateur à sec, le service gratuit a répondu', () => {
  it('l’en-tête X-LLM-Warning est noté dans le stockage, la réponse est rendue normalement', async () => {
    fetchMock.mockResolvedValue(json(201, { generation: { id: 4 } }, { 'X-LLM-Warning': 'user-key-quota' }));
    expect(await api('/generations', { method: 'POST', body: {} })).toEqual({ generation: { id: 4 } });
    expect(store[USER_KEY_EXHAUSTED_KEY]).toEqual(expect.any(Number));
  });

  it('sans en-tête, rien n’est noté', async () => {
    fetchMock.mockResolvedValue(json(201, { generation: { id: 4 } }));
    await api('/generations', { method: 'POST', body: {} });
    expect(USER_KEY_EXHAUSTED_KEY in store).toBe(false);
  });

  it('la page visible affiche l’avertissement une fois, puis l’efface ; un avertissement en attente s’affiche à l’ouverture', async () => {
    store[USER_KEY_EXHAUSTED_KEY] = 1; // noté par l'arrière-plan (génération lancée depuis le popup)
    watchUserKeyWarning();
    await flush();
    expect(document.querySelector('.toast-warning')?.textContent).toContain("Votre clé API n'a plus de crédits");
    expect(USER_KEY_EXHAUSTED_KEY in store).toBe(false);

    document.body.replaceChildren();
    fetchMock.mockResolvedValue(json(201, {}, { 'X-LLM-Warning': 'user-key-quota' }));
    await api('/recommendations/refresh', { method: 'POST' });
    await flush();
    expect(document.querySelectorAll('.toast-warning')).toHaveLength(1);
    expect(USER_KEY_EXHAUSTED_KEY in store).toBe(false);
  });
});

describe('CA-19 : aucune IA n’a répondu faute de crédits', () => {
  const quota = new ApiError(503, 'LLM_QUOTA_EXCEEDED', 'Les crédits du service d’IA gratuit sont épuisés pour le moment.',
    { user_key_exhausted: false, free_service_exhausted: true });
  const userKey = new ApiError(503, 'LLM_UNAVAILABLE', 'Votre clé API n’a plus de crédits, et le service d’IA gratuit ne répond pas.',
    { user_key_exhausted: true, free_service_exhausted: false });
  const down = new ApiError(503, 'LLM_UNAVAILABLE', 'Aucun service d’IA n’est disponible pour le moment.');

  it('le message de l’API, qui dit quelle clé est à sec, est affiché', () => {
    for (const message of [generateErrorMessage, recommendationErrorMessage]) {
      expect(message(quota)).toBe(quota.message);
      expect(message(userKey)).toBe(userKey.message);
    }
  });

  it('une simple panne garde le message habituel', () => {
    expect(generateErrorMessage(down)).toBe("Les services d'IA sont indisponibles, réessayez plus tard");
  });
});
