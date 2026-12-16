// Tests du réglage de l'URL de l'API et du jeton (B-01).
import { beforeEach, describe, expect, it } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import {
  getApiUrl, setApiUrl, normalizeApiUrl, originPattern, getToken, onTokenChange, setToken, clearToken, InvalidApiUrlError,
} from '../src/lib/storage';

let store: Record<string, unknown>;
beforeEach(() => { store = installFakeChrome(); });

describe("URL de l'API", () => {
  it('CA-4 : valeur par défaut https://mindboard-api-a8lr.onrender.com', async () => {
    expect(await getApiUrl()).toBe('https://mindboard-api-a8lr.onrender.com');
  });

  it('CA-4 : la barre oblique finale est retirée et la valeur conservée', async () => {
    await setApiUrl('  https://api.exemple.fr/v1/  ');
    expect(store.apiUrl).toBe('https://api.exemple.fr/v1');
    expect(await getApiUrl()).toBe('https://api.exemple.fr/v1');
  });

  it.each(['', 'pas une url', 'ftp://exemple.fr', 'javascript:alert(1)', 'https://user:mdp@exemple.fr', 'https://exemple.fr/?q=1', 'https://exemple.fr/#a'])(
    'CA-4 : « %s » est refusée sans modifier le réglage',
    async (bad) => {
      await expect(setApiUrl(bad)).rejects.toBeInstanceOf(InvalidApiUrlError);
      expect('apiUrl' in store).toBe(false);
    },
  );

  it("CA-3 : le motif d'autorisation couvre l'hôte, tous ports confondus", () => {
    expect(originPattern('http://localhost:3000')).toBe('http://localhost/*');
    expect(originPattern(normalizeApiUrl('https://api.exemple.fr:8443/v1'))).toBe('https://api.exemple.fr/*');
  });
});

describe('Jeton', () => {
  it('auth CA-38 : connexion, changement de compte et déconnexion sont annoncés, pas une session prolongée', async () => {
    const seen: (string | null)[] = [];
    onTokenChange((token) => seen.push(token));
    const jwt = (sub: string, iat: number) => `e30.${btoa(JSON.stringify({ sub, iat }))}.x`;
    await setToken(jwt('1', 1));
    await setToken(jwt('1', 2));
    await setToken(jwt('2', 3));
    await clearToken();
    expect(seen).toEqual([jwt('1', 1), jwt('2', 3), null]);
  });

  it('CA-5 : setToken, getToken puis clearToken', async () => {
    expect(await getToken()).toBeNull();
    await setToken('abc');
    expect(await getToken()).toBe('abc');
    await clearToken();
    expect(await getToken()).toBeNull();
  });
});
