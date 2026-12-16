// Tests de la clé LLM dans la page d'options (B-11, spec docs/specs/cle-api.md, CA-7).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { ApiError, NetworkError } from '../src/lib/api';
import { deleteLlmKey, getLlmKey, llmKeyErrorMessage, maskedKey, saveLlmKey } from '../src/lib/llm-key';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const stored = { base_url: 'https://api.openai.com/v1', model: 'gpt-4o-mini', key_last4: '1234', updated_at: '2026-12-15T12:00:00Z' };
let fetchMock: ReturnType<typeof vi.fn>;
let storage: Record<string, unknown>;

beforeEach(() => {
  storage = installFakeChrome({ token: 'jeton' });
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

describe('getLlmKey', () => {
  it('clé enregistrée → URL, modèle et 4 derniers caractères', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { llm_key: stored }));
    expect(await getLlmKey()).toEqual(stored);
    expect(fetchMock.mock.calls[0][0]).toBe('https://mindboard-api-a8lr.onrender.com/me/llm-key');
  });

  it('CA-5 : aucune clé (404) → null', async () => {
    fetchMock.mockResolvedValueOnce(json(404, { error: { code: 'NOT_FOUND', message: 'Aucune clé LLM enregistrée.' } }));
    expect(await getLlmKey()).toBeNull();
  });

  it('autre erreur → propagée', async () => {
    fetchMock.mockResolvedValueOnce(json(500, { error: { code: 'INTERNAL', message: 'x' } }));
    await expect(getLlmKey()).rejects.toBeInstanceOf(ApiError);
  });
});

describe('saveLlmKey (CA-7 : la clé n\'est jamais conservée dans l\'extension)', () => {
  it('PUT /me/llm-key avec les trois champs, réponse sans la clé', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { llm_key: stored }));
    const before = JSON.stringify(storage);
    expect(await saveLlmKey({ base_url: 'https://api.openai.com/v1', model: 'gpt-4o-mini', api_key: 'sk-secret-1234' })).toEqual(stored);
    const [url, init] = fetchMock.mock.calls[0];
    expect([url, init.method]).toEqual(['https://mindboard-api-a8lr.onrender.com/me/llm-key', 'PUT']);
    expect(JSON.parse(init.body)).toEqual({ base_url: 'https://api.openai.com/v1', model: 'gpt-4o-mini', api_key: 'sk-secret-1234' });
    expect(JSON.stringify(storage)).toBe(before);
    expect(JSON.stringify(storage)).not.toContain('sk-secret');
  });

  it('espaces autour de l\'URL et du modèle retirés ; la clé est envoyée telle quelle', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { llm_key: stored }));
    await saveLlmKey({ base_url: '  https://api.openai.com/v1 ', model: ' gpt-4o-mini ', api_key: 'sk-secret-1234' });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ base_url: 'https://api.openai.com/v1', model: 'gpt-4o-mini', api_key: 'sk-secret-1234' });
  });
});

describe('deleteLlmKey', () => {
  it('CA-5 : DELETE /me/llm-key → 204', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await deleteLlmKey();
    expect([fetchMock.mock.calls[0][0], fetchMock.mock.calls[0][1].method]).toEqual(['https://mindboard-api-a8lr.onrender.com/me/llm-key', 'DELETE']);
  });

  it('déjà supprimée ailleurs (404) → pas d\'erreur', async () => {
    fetchMock.mockResolvedValueOnce(json(404, { error: { code: 'NOT_FOUND', message: '…' } }));
    await expect(deleteLlmKey()).resolves.toBeUndefined();
  });
});

describe('Affichage', () => {
  it('CA-7 : clé masquée ••••1234', () => {
    expect(maskedKey('1234')).toBe('••••1234');
  });

  it('CA-3 : 400 → message par champ refusé', () => {
    const invalid = (...fields: string[]) =>
      new ApiError(400, 'VALIDATION_ERROR', '…', fields.map((field) => ({ field, issue: 'invalid' })));
    expect(llmKeyErrorMessage(invalid('base_url'))).toBe("L'URL doit commencer par https:// et ne contenir ni identifiant, ni « ? », ni « # ».");
    expect(llmKeyErrorMessage(invalid('model'))).toBe('Le modèle doit faire de 1 à 200 caractères.');
    expect(llmKeyErrorMessage(invalid('api_key'))).toBe('La clé doit faire de 8 à 500 caractères, sans espace ni accent.');
    expect(llmKeyErrorMessage(invalid('base_url', 'api_key'))).toBe(
      "L'URL doit commencer par https:// et ne contenir ni identifiant, ni « ? », ni « # ». La clé doit faire de 8 à 500 caractères, sans espace ni accent.");
  });

  it('401 → session expirée ; serveur injoignable → message du module api', () => {
    expect(llmKeyErrorMessage(new ApiError(401, 'UNAUTHORIZED', '…'))).toBe('Session expirée : reconnectez-vous depuis le popup.');
    expect(llmKeyErrorMessage(new NetworkError())).toBe("Serveur injoignable, vérifiez qu'il est démarré puis réessayez");
  });
});
