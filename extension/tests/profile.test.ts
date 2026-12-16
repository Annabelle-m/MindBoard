// Modification du profil, changement de mot de passe et suppression du compte (B-13).
// Spec : docs/specs/interface.md CA-16 à CA-19 ; routes PATCH /me et DELETE /me de docs/api.md.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { ApiError, NetworkError } from '../src/lib/api';
import { changePassword, deleteAccount, profileErrorMessage, updateProfile } from '../src/lib/profile';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const rejection = (p: Promise<unknown>): Promise<any> =>
  p.then(() => { throw new Error('aucune erreur levée'); }, (e) => e);

const user = { id: 1, first_name: 'Anaïs', last_name: 'Martin', email: 'ana@exemple.fr', created_at: '2026-12-15T09:00:00.000Z' };
let store: Record<string, unknown>;
let fetchMock: ReturnType<typeof vi.fn>;
const sent = () => {
  const [url, init] = fetchMock.mock.calls[0]!;
  return { url, method: init.method, auth: new Headers(init.headers).get('Authorization'), body: JSON.parse(init.body) };
};

beforeEach(() => {
  store = installFakeChrome({ token: 'jeton-ana', 'favorites:1': [3, 4], 'favorites:2': [9], apiUrl: 'https://mindboard-api-a8lr.onrender.com' });
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

describe('CA-16 : modifier ses informations', () => {
  it('envoie seulement les champs donnés, avec le jeton, et renvoie l’utilisateur', async () => {
    fetchMock.mockResolvedValue(json(200, { user }));
    expect(await updateProfile({ first_name: 'Anaïs' })).toEqual(user);
    expect(sent()).toEqual({ url: 'https://mindboard-api-a8lr.onrender.com/me', method: 'PATCH', auth: 'Bearer jeton-ana', body: { first_name: 'Anaïs' } });
  });

  it('un changement d’email part avec le mot de passe actuel', async () => {
    fetchMock.mockResolvedValue(json(200, { user }));
    await updateProfile({ email: 'nouveau@exemple.fr', current_password: 'secret-1234' });
    expect(sent().body).toEqual({ email: 'nouveau@exemple.fr', current_password: 'secret-1234' });
  });
});

describe('CA-18 : changer son mot de passe', () => {
  it('envoie l’ancien et le nouveau, rien d’autre', async () => {
    fetchMock.mockResolvedValue(json(200, { user }));
    await changePassword('ancien-mot-de-passe', 'nouveau-mot-de-passe');
    expect(sent()).toMatchObject({ method: 'PATCH', body: { current_password: 'ancien-mot-de-passe', new_password: 'nouveau-mot-de-passe' } });
    expect(Object.keys(sent().body).sort()).toEqual(['current_password', 'new_password']);
  });

  it('n’enregistre aucun mot de passe dans le navigateur', async () => {
    fetchMock.mockResolvedValue(json(200, { user }));
    await changePassword('ancien-mot-de-passe', 'nouveau-mot-de-passe');
    expect(JSON.stringify(store)).not.toMatch(/mot-de-passe/);
  });
});

describe('CA-19 : supprimer son compte', () => {
  it('envoie le mot de passe, puis efface le jeton et les réglages de ce compte seulement', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await deleteAccount(1, 'secret-1234');
    expect(sent()).toMatchObject({ method: 'DELETE', url: 'https://mindboard-api-a8lr.onrender.com/me', body: { password: 'secret-1234' } });
    expect(store).not.toHaveProperty('token');
    expect(store).not.toHaveProperty('favorites:1');
    expect(store['favorites:2']).toEqual([9]);
    expect(store.apiUrl).toBe('https://mindboard-api-a8lr.onrender.com');
  });

  it('mot de passe faux (403) : rien n’est effacé', async () => {
    fetchMock.mockResolvedValue(json(403, { error: { code: 'WRONG_PASSWORD', message: 'Mot de passe actuel incorrect.' } }));
    const error = await rejection(deleteAccount(1, 'faux'));
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(403);
    expect(store.token).toBe('jeton-ana');
    expect(store['favorites:1']).toEqual([3, 4]);
  });

  it('serveur injoignable : rien n’est effacé', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await rejection(deleteAccount(1, 'secret-1234'))).toBeInstanceOf(NetworkError);
    expect(store.token).toBe('jeton-ana');
  });
});

describe('CA-17 : messages d’erreur', () => {
  const api = (status: number, code: string, details?: unknown) => new ApiError(status, code, 'Message technique', details);

  it('mot de passe faux → message dédié, et le jeton n’est pas touché (pas de 401)', async () => {
    fetchMock.mockResolvedValue(json(403, { error: { code: 'WRONG_PASSWORD', message: 'Mot de passe actuel incorrect.' } }));
    const error = await rejection(updateProfile({ email: 'x@exemple.fr', current_password: 'faux' }));
    expect(profileErrorMessage(error)).toBe('Mot de passe actuel incorrect');
    expect(store.token).toBe('jeton-ana');
  });

  it.each<[ApiError | NetworkError | Error, string]>([
    [api(409, 'EMAIL_TAKEN'), 'Un compte existe déjà avec cet email'],
    [api(400, 'VALIDATION_ERROR', [{ field: 'email', issue: 'invalid_format' }]), 'Champs à corriger : email'],
    [api(400, 'VALIDATION_ERROR', [{ field: 'new_password', issue: 'too_small' }, { field: 'current_password', issue: 'required' }]),
      'Champs à corriger : nouveau mot de passe, mot de passe actuel'],
    [new NetworkError(), "Serveur injoignable, vérifiez qu'il est démarré puis réessayez"],
    [new Error('boum'), 'Erreur inattendue, réessayez.'],
  ])('%s', (error, message) => {
    expect(profileErrorMessage(error)).toBe(message);
  });
});
