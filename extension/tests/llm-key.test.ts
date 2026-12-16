// Tests de la clé LLM dans la page d'options (B-11, spec docs/specs/cle-api.md, CA-7).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { ApiError, NetworkError } from '../src/lib/api';
import { addLlmKey, deleteLlmKey, listLlmKeys, llmKeyErrorMessage, maskedKey, setLlmKeyActive } from '../src/lib/llm-key';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const stored = { id: 3, active: true, base_url: 'https://api.openai.com/v1', model: 'gpt-4o-mini', key_last4: '1234', updated_at: '2026-12-15T12:00:00Z' };
let fetchMock: ReturnType<typeof vi.fn>;
let storage: Record<string, unknown>;

beforeEach(() => {
  storage = installFakeChrome({ token: 'jeton' });
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

describe('listLlmKeys', () => {
  it('clés enregistrées : URL, modèle, 4 derniers caractères et celle qui est utilisée', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { llm_keys: [stored] }));
    expect(await listLlmKeys()).toEqual([stored]);
    expect(fetchMock.mock.calls[0][0]).toBe('https://mindboard-api-a8lr.onrender.com/me/llm-keys');
  });

  it('erreur → propagée', async () => {
    fetchMock.mockResolvedValueOnce(json(500, { error: { code: 'INTERNAL', message: 'x' } }));
    await expect(listLlmKeys()).rejects.toBeInstanceOf(ApiError);
  });
});

it.each([true, false])('CA-16 : utiliser une clé ou non (%s) → PATCH, sans la supprimer', async (active) => {
  fetchMock.mockResolvedValueOnce(json(200, { llm_key: { ...stored, active } }));
  await setLlmKeyActive(3, active);
  const [url, init] = fetchMock.mock.calls[0];
  expect([url, init.method, JSON.parse(init.body)]).toEqual(['https://mindboard-api-a8lr.onrender.com/me/llm-keys/3', 'PATCH', { active }]);
});

describe('addLlmKey (CA-7 : la clé n\'est jamais conservée dans l\'extension)', () => {
  it('POST /me/llm-keys avec les trois champs, réponse sans la clé', async () => {
    fetchMock.mockResolvedValueOnce(json(201, { llm_key: stored }));
    const before = JSON.stringify(storage);
    expect(await addLlmKey({ base_url: 'https://api.openai.com/v1', model: 'gpt-4o-mini', api_key: 'sk-secret-1234' })).toEqual(stored);
    const [url, init] = fetchMock.mock.calls[0];
    expect([url, init.method]).toEqual(['https://mindboard-api-a8lr.onrender.com/me/llm-keys', 'POST']);
    expect(JSON.parse(init.body)).toEqual({ base_url: 'https://api.openai.com/v1', model: 'gpt-4o-mini', api_key: 'sk-secret-1234' });
    expect(JSON.stringify(storage)).toBe(before);
    expect(JSON.stringify(storage)).not.toContain('sk-secret');
  });

  it('espaces autour de l\'URL et du modèle retirés ; la clé est envoyée telle quelle', async () => {
    fetchMock.mockResolvedValueOnce(json(201, { llm_key: stored }));
    await addLlmKey({ base_url: '  https://api.openai.com/v1 ', model: ' gpt-4o-mini ', api_key: 'sk-secret-1234' });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ base_url: 'https://api.openai.com/v1', model: 'gpt-4o-mini', api_key: 'sk-secret-1234' });
  });
});

describe('deleteLlmKey', () => {
  it('CA-5 : DELETE /me/llm-keys/:id → 204', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await deleteLlmKey(3);
    expect([fetchMock.mock.calls[0][0], fetchMock.mock.calls[0][1].method]).toEqual(['https://mindboard-api-a8lr.onrender.com/me/llm-keys/3', 'DELETE']);
  });

  it('déjà supprimée ailleurs (404) → pas d\'erreur', async () => {
    fetchMock.mockResolvedValueOnce(json(404, { error: { code: 'NOT_FOUND', message: '…' } }));
    await expect(deleteLlmKey(3)).resolves.toBeUndefined();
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
