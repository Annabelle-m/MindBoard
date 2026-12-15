// Ce que le popup doit savoir d'une page sans charger Readability : types du résultat et pages refusées.
// Le popup n'embarque que ce fichier ; l'extraction elle-même (extract.ts) n'est chargée que dans l'onglet.

export type Kind = 'article' | 'documentation' | 'video' | 'post';
export interface Extracted {
  url: string;
  title: string;
  kind: Kind;
  content: string;
  /** Image annoncée par la page, si elle en a une. */
  image?: string;
  /** Vrai si `content` contient la transcription de la vidéo. */
  transcript?: boolean;
}

export const host = (url: URL) => url.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '');

export class UnsupportedPageError extends Error {
  constructor() {
    super('Page non prise en charge');
    this.name = 'UnsupportedPageError';
  }
}

/** Refuse avant toute injection et tout appel à l'API les pages où l'extraction est impossible ou interdite (CA-7). */
export function checkSupportedUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsupportedPageError();
  }
  const h = url.hostname.toLowerCase();
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    h === 'chromewebstore.google.com' ||
    (h === 'chrome.google.com' && url.pathname.startsWith('/webstore')) ||
    h === 'addons.mozilla.org' ||
    /\.pdf$/i.test(url.pathname)
  ) {
    throw new UnsupportedPageError();
  }
  return url;
}

/** Coupe à `max` unités sans séparer les deux moitiés d'un emoji. */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}
