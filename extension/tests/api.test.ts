// Tests du module d'appel à l'API (B-01). Chaque test cite le critère de docs/tasks/B-01-squelette-extension.md.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { api, ApiError, NetworkError } from '../src/lib/api';
import { DEFAULT_API_URL, setApiUrl } from '../src/lib/storage';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Attend l'échec de la promesse et renvoie l'erreur (échoue si elle réussit). */
const rejection = (p: Promise<unknown>): Promise<any> =>
  p.then(() => { throw new Error('aucune erreur levée'); }, (e) => e);

let store: Record<string, unknown>;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  store = installFakeChrome();
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

describe('URL de base', () => {
  it('CA-4 : sans réglage, appelle https://mindboard-api-a8lr.onrender.com', async () => {
    fetchMock.mockResolvedValue(json(200, { status: 'ok' }));
    await api('/health', { auth: false });
    expect(DEFAULT_API_URL).toBe('https://mindboard-api-a8lr.onrender.com');
    expect(fetchMock.mock.calls[0][0]).toBe('https://mindboard-api-a8lr.onrender.com/health');
  });

  it("CA-4 : l'URL réglée dans les options est utilisée à l'appel suivant", async () => {
    fetchMock.mockResolvedValue(json(200, { status: 'ok' }));
    await setApiUrl('https://api.exemple.fr/');
    await api('/health', { auth: false });
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.exemple.fr/health');
  });
});

describe('Jeton', () => {
  it('CA-5 : le jeton stocké est ajouté en Authorization: Bearer', async () => {
    store.token = 'jeton-de-test';
    fetchMock.mockResolvedValue(json(200, { user: { id: 1 } }));
    const res = await api<{ user: { id: number } }>('/me');
    expect(res).toEqual({ user: { id: 1 } });
    const headers = new Headers(fetchMock.mock.calls[0][1].headers);
    expect(headers.get('Authorization')).toBe('Bearer jeton-de-test');
  });

  it("CA-5 : une route publique (auth: false) n'envoie pas le jeton", async () => {
    store.token = 'jeton-de-test';
    fetchMock.mockResolvedValue(json(200, { status: 'ok' }));
    await api('/health', { auth: false });
    const headers = new Headers(fetchMock.mock.calls[0][1].headers);
    expect(headers.has('Authorization')).toBe(false);
  });

  it('CA-5 : un corps est envoyé en JSON avec la bonne méthode', async () => {
    fetchMock.mockResolvedValue(json(201, { user: { id: 2 } }));
    await api('/auth/register', { method: 'POST', body: { email: 'a@b.fr' }, auth: false });
    const init = fetchMock.mock.calls[0][1];
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"email":"a@b.fr"}');
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json');
  });

  it('CA-6 : un 401 sur une route protégée supprime le jeton et lève ApiError 401', async () => {
    store.token = 'jeton-expire';
    fetchMock.mockResolvedValue(json(401, { error: { code: 'UNAUTHORIZED', message: 'Jeton expiré.' } }));
    const err = await rejection(api('/me'));
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(401);
    expect(err.code).toBe('UNAUTHORIZED');
    expect('token' in store).toBe(false);
  });

  it('CA-6 : un 401 sur /auth/login (identifiants faux) ne touche pas au stockage', async () => {
    store.token = 'autre-jeton';
    fetchMock.mockResolvedValue(json(401, { error: { code: 'UNAUTHORIZED', message: 'Identifiants incorrects.' } }));
    await expect(api('/auth/login', { method: 'POST', body: {}, auth: false })).rejects.toBeInstanceOf(ApiError);
    expect(store.token).toBe('autre-jeton');
  });
});

describe('Erreurs', () => {
  it("CA-7 : une erreur au format du contrat devient ApiError avec code, message et détails", async () => {
    fetchMock.mockResolvedValue(
      json(409, { error: { code: 'CARD_EXISTS', message: 'Déjà enregistrée.', details: { card_id: 42 } } }),
    );
    const err = await rejection(api('/cards', { method: 'POST', body: {} }));
    expect(err).toBeInstanceOf(ApiError);
    expect([err.status, err.code, err.message]).toEqual([409, 'CARD_EXISTS', 'Déjà enregistrée.']);
    expect(err.details).toEqual({ card_id: 42 });
  });

  it("CA-7 : une erreur sans corps JSON devient ApiError générique", async () => {
    fetchMock.mockResolvedValue(new Response('Bad Gateway', { status: 502 }));
    const err = await rejection(api('/health', { auth: false }));
    expect(err).toBeInstanceOf(ApiError);
    expect([err.status, err.code]).toEqual([502, 'HTTP_ERROR']);
  });

  it('CA-7 : serveur injoignable → NetworkError avec le message de la spec popup', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const err = await rejection(api('/health', { auth: false }));
    expect(err).toBeInstanceOf(NetworkError);
    expect(err.message).toBe("Serveur injoignable, vérifiez qu'il est démarré puis réessayez");
  });

  it('CA-7 : 204 renvoie undefined', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(api('/cards/1', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('auth CA-38 : le jeton prolongé remplace l\'ancien, sauf après une déconnexion', async () => {
    const store = installFakeChrome({ token: 'ancien' });
    const renewed = () => new Response('{}', { status: 200, headers: { 'X-Session-Token': 'nouveau' } });
    fetchMock.mockImplementationOnce(async () => renewed());
    await api('/me');
    expect(store.token).toBe('nouveau');
    fetchMock.mockImplementationOnce(async () => { delete store.token; return renewed(); });
    await api('/me');
    expect(store.token).toBeUndefined();
  });

  it('auth CA-38 : un 401 sur un jeton déjà remplacé ne déconnecte pas', async () => {
    const store = installFakeChrome({ token: 'ancien' });
    fetchMock.mockImplementationOnce(async () => { store.token = 'nouveau'; return new Response('{}', { status: 401 }); });
    await expect(api('/me')).rejects.toMatchObject({ status: 401 });
    expect(store.token).toBe('nouveau');
  });
});
