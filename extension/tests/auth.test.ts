// Tests de la connexion, de l'inscription et des messages d'erreur (B-02, spec docs/specs/auth.md).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { authErrorMessage, login, logout, register } from '../src/lib/auth';
import { ApiError, NetworkError } from '../src/lib/api';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const rejection = (p: Promise<unknown>): Promise<any> =>
  p.then(() => { throw new Error('aucune erreur levée'); }, (e) => e);

const user = { id: 1, first_name: 'Ana', last_name: 'Martin', email: 'ana@exemple.fr', created_at: '2026-12-15T09:00:00.000Z' };
let store: Record<string, unknown>;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  store = installFakeChrome();
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

describe('Connexion', () => {
  it('CA-9 : une connexion réussie conserve le jeton et renvoie l\'utilisateur', async () => {
    fetchMock.mockResolvedValue(json(200, { token: 'jeton-ana', expires_at: '2026-12-15T11:00:00.000Z', user }));
    expect(await login('ana@exemple.fr', 'au-moins-8')).toEqual(user);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/auth/login');
    expect(JSON.parse(init.body)).toEqual({ email: 'ana@exemple.fr', password: 'au-moins-8' });
    expect(store.token).toBe('jeton-ana');
  });

  it('CA-11 : identifiants refusés → pas de jeton, message « Email ou mot de passe incorrect »', async () => {
    fetchMock.mockResolvedValue(json(401, { error: { code: 'UNAUTHORIZED', message: 'Identifiants incorrects.' } }));
    const err = await rejection(login('ana@exemple.fr', 'mauvais-mdp'));
    expect('token' in store).toBe(false);
    expect(authErrorMessage(err)).toBe('Email ou mot de passe incorrect');
  });
});

describe('Inscription', () => {
  it('CA-9 : une inscription réussie crée le compte puis connecte', async () => {
    fetchMock
      .mockResolvedValueOnce(json(201, { user }))
      .mockResolvedValueOnce(json(200, { token: 'jeton-ana', expires_at: '…', user }));
    const fields = { first_name: 'Ana', last_name: 'Martin', email: 'Ana@Exemple.fr', password: 'au-moins-8' };
    expect(await register(fields)).toEqual(user);
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      'http://localhost:3000/auth/register',
      'http://localhost:3000/auth/login',
    ]);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual(fields);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ email: 'Ana@Exemple.fr', password: 'au-moins-8' });
    expect(store.token).toBe('jeton-ana');
  });

  it('CA-11 : email déjà utilisé (409) → « Un compte existe déjà avec cet email », pas de connexion', async () => {
    fetchMock.mockResolvedValue(json(409, { error: { code: 'EMAIL_TAKEN', message: 'Email déjà utilisé.' } }));
    const err = await rejection(register({ first_name: 'Ana', last_name: 'Martin', email: 'ana@x.fr', password: 'au-moins-8' }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(authErrorMessage(err)).toBe('Un compte existe déjà avec cet email');
    expect('token' in store).toBe(false);
  });

  it('CA-11 : 400 → message qui nomme les champs en cause, dans l\'ordre reçu', () => {
    const err = new ApiError(400, 'VALIDATION_ERROR', 'Requête invalide.', [
      { field: 'email', issue: 'invalid' },
      { field: 'password', issue: 'too_short' },
    ]);
    expect(authErrorMessage(err)).toBe('Champs à corriger : email, mot de passe');
  });

  it('CA-11 : 400 sans détail exploitable → message de l\'API', () => {
    expect(authErrorMessage(new ApiError(400, 'VALIDATION_ERROR', 'Requête invalide.'))).toBe('Requête invalide.');
  });
});

describe('Autres cas', () => {
  it('serveur injoignable → message de la spec popup', () => {
    expect(authErrorMessage(new NetworkError())).toBe("Serveur injoignable, vérifiez qu'il est démarré puis réessayez");
  });

  it('autre erreur de l\'API → message de l\'API', () => {
    expect(authErrorMessage(new ApiError(500, 'INTERNAL_ERROR', 'Erreur interne.'))).toBe('Erreur interne.');
  });

  it('CA-9 : la déconnexion supprime le jeton', async () => {
    store.token = 'jeton-ana';
    await logout();
    expect('token' in store).toBe(false);
  });
});
