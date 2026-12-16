// Tests de la connexion, de l'inscription et des messages d'erreur (B-02, spec docs/specs/auth.md).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { authErrorMessage, login, logout, register, renewRecoveryCode, resetPassword } from '../src/lib/auth';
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
    expect(url).toBe('https://mindboard-api-a8lr.onrender.com/auth/login');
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
  it('CA-33 : une inscription réussie renvoie le code de récupération, sans connecter', async () => {
    fetchMock.mockResolvedValueOnce(json(201, { user, recovery_code: 'K7QF-2M9X-HD4R-8WZN' }));
    const fields = { first_name: 'Ana', last_name: 'Martin', email: 'Ana@Exemple.fr', password: 'au-moins-8' };
    expect(await register(fields)).toBe('K7QF-2M9X-HD4R-8WZN');
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(['https://mindboard-api-a8lr.onrender.com/auth/register']);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual(fields);
    expect('token' in store).toBe(false); // connexion seulement quand le code est noté (auth-forms)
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

describe('Mot de passe oublié', () => {
  it('CA-32 : envoie email, code et nouveau mot de passe sans jeton, renvoie le nouveau code', async () => {
    store.token = 'ancien-jeton';
    fetchMock.mockResolvedValue(json(200, { recovery_code: 'NEW0-NEW1-NEW2-NEW3' }));
    expect(await resetPassword('ana@exemple.fr', 'k7qf 2m9x hd4r 8wzn', 'nouveau-secret')).toBe('NEW0-NEW1-NEW2-NEW3');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://mindboard-api-a8lr.onrender.com/auth/reset-password');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ email: 'ana@exemple.fr', recovery_code: 'k7qf 2m9x hd4r 8wzn', new_password: 'nouveau-secret' });
    expect(new Headers(init.headers).has('Authorization')).toBe(false);
  });

  it('CA-35 : code refusé (401) → « Email ou code de récupération incorrect », le jeton reste', async () => {
    store.token = 'jeton-actuel';
    fetchMock.mockResolvedValue(json(401, { error: { code: 'INVALID_RECOVERY_CODE', message: '…' } }));
    const err = await rejection(resetPassword('ana@exemple.fr', 'MAUV-AIS0-CODE-0000', 'nouveau-secret'));
    expect(authErrorMessage(err)).toBe('Email ou code de récupération incorrect');
    expect(store.token).toBe('jeton-actuel');
  });

  it('CA-35 : 400 sur le code → le champ est nommé', () => {
    const err = new ApiError(400, 'VALIDATION_ERROR', 'Requête invalide.', [{ field: 'recovery_code', issue: 'invalid_format' }]);
    expect(authErrorMessage(err)).toBe('Champs à corriger : code de récupération');
  });

  it('CA-34 : nouveau code depuis le profil, avec le mot de passe et le jeton', async () => {
    store.token = 'jeton-ana';
    fetchMock.mockResolvedValue(json(201, { recovery_code: 'NEW0-NEW1-NEW2-NEW3' }));
    expect(await renewRecoveryCode('au-moins-8')).toBe('NEW0-NEW1-NEW2-NEW3');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://mindboard-api-a8lr.onrender.com/me/recovery-code');
    expect(JSON.parse(init.body)).toEqual({ password: 'au-moins-8' });
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer jeton-ana');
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
