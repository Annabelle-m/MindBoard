// Réglages conservés dans chrome.storage.local : URL de l'API et jeton JWT (D-03).
// Aucun secret n'est écrit dans le code : le jeton vient de l'API à la connexion.

// API hébergée sur Render (docs/config/render.md). En local : http://localhost:3000, à saisir dans Paramètres > Serveur
export const DEFAULT_API_URL = 'https://mindboard-api-a8lr.onrender.com';
const API_URL_KEY = 'apiUrl';
const TOKEN_KEY = 'token';

export class InvalidApiUrlError extends Error {
  constructor() {
    super("URL de l'API invalide : http:// ou https://, sans identifiants, paramètres ni ancre.");
    this.name = 'InvalidApiUrlError';
  }
}

/** Vérifie et normalise une URL d'API saisie par l'utilisateur (sans barre oblique finale). */
export function normalizeApiUrl(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new InvalidApiUrlError();
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new InvalidApiUrlError();
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}

/** Motif d'autorisation d'hôte pour une URL d'API (les motifs ne tiennent pas compte du port). */
export function originPattern(apiUrl: string): string {
  const url = new URL(apiUrl);
  return `${url.protocol}//${url.hostname}/*`;
}

export async function getApiUrl(): Promise<string> {
  const items = await chrome.storage.local.get(API_URL_KEY);
  return (items[API_URL_KEY] as string | undefined) ?? DEFAULT_API_URL;
}

export async function setApiUrl(input: string): Promise<string> {
  const url = normalizeApiUrl(input);
  await chrome.storage.local.set({ [API_URL_KEY]: url });
  return url;
}

export async function getToken(): Promise<string | null> {
  const items = await chrome.storage.local.get(TOKEN_KEY);
  return (items[TOKEN_KEY] as string | undefined) ?? null;
}

export async function setToken(token: string): Promise<void> {
  await chrome.storage.local.set({ [TOKEN_KEY]: token });
}

export async function clearToken(): Promise<void> {
  await chrome.storage.local.remove(TOKEN_KEY);
}

/** Compte désigné par un jeton, sans le vérifier : c'est le rôle de l'API. */
function accountOf(token: unknown): string | null {
  try {
    return JSON.parse(atob(String(token).split('.')[1]!.replaceAll('-', '+').replaceAll('_', '/'))).sub ?? null;
  } catch {
    return null;
  }
}

/** Appelle `callback` à chaque connexion ou déconnexion, dans toutes les pages de l'extension. Pas quand la session est seulement prolongée (auth CA-38). */
export function onTokenChange(callback: (token: string | null) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && TOKEN_KEY in changes) {
      const { oldValue, newValue } = changes[TOKEN_KEY];
      const account = accountOf(newValue);
      if (account !== null && account === accountOf(oldValue)) return;
      callback((newValue as string | undefined) ?? null);
    }
  });
}

// --- Clé API de l'utilisateur à court de crédits (cle-api CA-18) ---
// La génération du popup tourne en arrière-plan, sans page pour afficher un message : l'avertissement
// passe par le stockage et s'affiche dans la prochaine page de l'extension visible (lib/llm-warning.ts).
export const USER_KEY_EXHAUSTED_KEY = 'llm-user-key-exhausted';

export async function flagUserKeyExhausted(): Promise<void> {
  await chrome.storage.local.set({ [USER_KEY_EXHAUSTED_KEY]: Date.now() });
}

// Anciennes catégories favorites de l'accueil, remplacées par les cours récents (A-12) : seulement effacées avec le compte
const favoritesKey = (userId: number) => `favorites:${userId}`;

// --- Icônes choisies pour les catégories (CA-26) : identifiant de catégorie → nom d'icône, ou « none » ---
const iconsKey = (userId: number) => `category-icons:${userId}`;

export async function getCategoryIcons(userId: number): Promise<Record<string, string>> {
  const key = iconsKey(userId);
  return ((await chrome.storage.local.get(key))[key] as Record<string, string> | undefined) ?? {};
}

export async function setCategoryIcons(userId: number, icons: Record<string, string>): Promise<void> {
  await chrome.storage.local.set({ [iconsKey(userId)]: icons });
}

/** Efface les réglages d'affichage d'un compte supprimé. */
export async function clearAccountData(userId: number): Promise<void> {
  await chrome.storage.local.remove([favoritesKey(userId), iconsKey(userId)]);
}
