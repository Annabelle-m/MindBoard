// Image d'un article (CA-29) : miniature YouTube déduite de l'adresse, sinon image annoncée par la page à l'enregistrement.
// L'adresse de l'image est gardée par le navigateur (la base n'a pas de colonne pour elle), l'image n'est pas copiée.
const PREFIX = 'image:';

/** Même clé pour la page lue et pour la carte renvoyée par l'API, qui retire le fragment. */
function keyOf(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  return PREFIX + parsed.href;
}

/** Adresse venant d'une page non fiable : https seulement, longueur limitée. */
export function safeImageUrl(raw: string, base?: string): string | null {
  if (!raw || !URL.canParse(raw, base)) return null;
  const url = new URL(raw, base);
  return url.protocol === 'https:' && !url.username && url.href.length <= 2048 ? url.href : null;
}

export function youtubeThumbnail(raw: string): string | null {
  if (!URL.canParse(raw)) return null;
  const url = new URL(raw);
  const host = url.hostname.replace(/^(www|m)\./, '');
  const id = host === 'youtu.be' ? url.pathname.slice(1)
    : host === 'youtube.com' ? url.searchParams.get('v') ?? /^\/(?:shorts|live|embed)\/([^/]+)/.exec(url.pathname)?.[1] : null;
  return id && /^[\w-]{6,20}$/.test(id) ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : null;
}

export async function rememberImage(pageUrl: string, image: string | undefined): Promise<void> {
  const safe = image && safeImageUrl(image);
  if (safe) await chrome.storage.local.set({ [keyOf(pageUrl)]: safe });
}

export async function forgetImage(pageUrl: string): Promise<void> {
  await chrome.storage.local.remove(keyOf(pageUrl));
}

/** Compte supprimé : aucune adresse lue ne reste dans le navigateur. */
export async function forgetAllImages(): Promise<void> {
  const keys = Object.keys(await chrome.storage.local.get(null)).filter((key) => key.startsWith(PREFIX));
  await chrome.storage.local.remove(keys);
}

/** Images des cartes, dans le même ordre. Sans image connue, la page garde le dessin de la catégorie. */
export async function imagesFor(urls: string[]): Promise<(string | null)[]> {
  const keys = urls.map((url) => (URL.canParse(url) ? keyOf(url) : PREFIX));
  const stored = keys.length ? await chrome.storage.local.get(keys) : {};
  return urls.map((url, i) => youtubeThumbnail(url) ?? safeImageUrl(String(stored[keys[i]!] ?? '')));
}
