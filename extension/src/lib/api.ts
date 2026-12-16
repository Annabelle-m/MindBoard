// Module unique d'appel à l'API (contrat : docs/api.md).
// - URL de base lue dans les réglages (page d'options) ;
// - jeton ajouté automatiquement en Authorization: Bearer ;
// - 401 sur une route protégée : le jeton est supprimé, ce qui ramène les pages à l'écran de connexion
//   (elles écoutent onTokenChange).
import { clearToken, getApiUrl, getToken, setToken } from './storage';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export class NetworkError extends Error {
  constructor() {
    super("Serveur injoignable, vérifiez qu'il est démarré puis réessayez");
    this.name = 'NetworkError';
  }
}

export interface ApiOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  /** false pour les routes publiques : /health, /auth/register, /auth/login. */
  auth?: boolean;
}

export async function api<T = unknown>(path: string, { method = 'GET', body, auth = true }: ApiOptions = {}): Promise<T> {
  const headers = new Headers({ Accept: 'application/json' });
  const token = auth ? await getToken() : null;
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${await getApiUrl()}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new NetworkError();
  }

  // Session prolongée (auth CA-38), sauf si l'utilisateur s'est déconnecté ou a changé de compte pendant la requête
  const renewed = response.headers.get('X-Session-Token');
  if (renewed && token && (await getToken()) === token) await setToken(renewed);

  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    // Le jeton refusé peut avoir été remplacé entre-temps par une autre requête : on garde alors le nouveau
    if (response.status === 401 && auth && (await getToken()) === token) await clearToken();
    const error = data?.error;
    throw new ApiError(
      response.status,
      typeof error?.code === 'string' ? error.code : 'HTTP_ERROR',
      typeof error?.message === 'string' ? error.message : `Erreur ${response.status}`,
      error?.details,
    );
  }
  return data as T;
}
