// Extraction du contenu d'une page (spec docs/specs/extraction.md).
// `extract(document, url)` est une fonction pure : elle lit la page sans la modifier et renvoie du texte brut.
// Elle est injectée à la demande dans l'onglet (voir extract-tab.ts), jamais chargée en permanence.
import { Readability } from '@mozilla/readability';

export type Kind = 'article' | 'documentation' | 'video' | 'post';
export interface Extracted {
  url: string;
  title: string;
  kind: Kind;
  content: string;
}

/** Limites du contrat d'API (D-04) : `content` 1 à 100 000 caractères, `title` 1 à 300. */
export const MAX_CONTENT = 100_000;
export const MAX_TITLE = 300;

export class UnsupportedPageError extends Error {
  constructor() {
    super('Page non prise en charge');
    this.name = 'UnsupportedPageError';
  }
}

const host = (url: URL) => url.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '');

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

const DOC_WORD = /^(docs?|developers?|reference|api|man\d*|man-pages)$/;

export function detectKind(raw: string): Kind {
  const url = new URL(raw);
  const h = host(url);
  const path = url.pathname;
  if ((h === 'youtube.com' && (path === '/watch' || path.startsWith('/shorts/'))) || (h === 'youtu.be' && path.length > 1)) {
    return 'video';
  }
  if ((h === 'x.com' || h === 'twitter.com') && /^\/[^/]+\/status\/\d+/.test(path)) return 'post';
  if (h === 'instagram.com' && /\/(p|reel)\/[^/]+/.test(path)) return 'post';
  const words = [...url.hostname.toLowerCase().split('.'), ...path.toLowerCase().split('/')];
  if (words.some((w) => DOC_WORD.test(w))) return 'documentation';
  return 'article';
}

// --- Texte brut ---------------------------------------------------------------------------------

const SKIPPED = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'CANVAS', 'IFRAME', 'OBJECT', 'EMBED']);
const BLOCKS = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DD', 'DIV', 'DL', 'DT', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM',
  'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TABLE',
  'TR', 'UL',
]);

/** Texte d'un nœud, avec un saut de ligne entre les blocs, sans le contenu des scripts ni des styles. */
function textOf(node: Node | null | undefined): string {
  if (!node) return '';
  const parts: string[] = [];
  const walk = (n: Node) => {
    if (n.nodeType === 3) {
      parts.push(n.nodeValue ?? '');
      return;
    }
    if (n.nodeType !== 1 && n.nodeType !== 9 && n.nodeType !== 11) return;
    const tag = n.nodeType === 1 ? (n as Element).tagName.toUpperCase() : '';
    if (SKIPPED.has(tag)) return;
    if (tag === 'BR') return void parts.push('\n');
    const block = BLOCKS.has(tag);
    if (block) parts.push('\n');
    n.childNodes.forEach(walk);
    if (block) parts.push('\n');
  };
  walk(node);
  return normalize(parts.join(''));
}

/** Espaces normalisés : un seul espace entre les mots, au plus une ligne vide entre deux paragraphes. */
export function normalize(text: string): string {
  return text
    .replace(/ /g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t\f\v\r]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Coupe à `max` unités sans séparer les deux moitiés d'un emoji. */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

const meta = (doc: Document, selector: string) => normalize(doc.querySelector<HTMLMetaElement>(selector)?.content ?? '');
const first = (...values: string[]) => values.find((v) => v.length > 0) ?? '';

// --- Extraction par type ------------------------------------------------------------------------

function mainText(doc: Document): string {
  // Readability modifie le document qu'on lui donne : on travaille sur une copie.
  const clone = doc.cloneNode(true) as Document;
  const article = new Readability(clone, { serializer: (el: Node) => el } as any).parse();
  const text = textOf(article?.content as unknown as Node | undefined);
  return text || textOf(doc.body);
}

function pageTitle(doc: Document): string {
  return first(meta(doc, 'meta[property="og:title"]'), normalize(doc.title));
}

function youtube(doc: Document): Pick<Extracted, 'title' | 'content'> {
  const title = first(
    textOf(doc.querySelector('ytd-watch-metadata h1')),
    meta(doc, 'meta[name="title"]'),
    meta(doc, 'meta[property="og:title"]'),
    normalize(doc.title.replace(/ - YouTube$/, '')),
  );
  // La page YouTube change sans rechargement : les éléments affichés sont plus fiables que les balises meta.
  const description = first(
    textOf(doc.querySelector('#description-inline-expander yt-attributed-string')),
    textOf(doc.querySelector('#description yt-attributed-string, #description yt-formatted-string')),
    meta(doc, 'meta[name="description"]'),
    meta(doc, 'meta[property="og:description"]'),
  );
  return { title, content: [title, description].filter(Boolean).join('\n\n') };
}

function xPost(doc: Document, url: URL): Pick<Extracted, 'title' | 'content'> {
  const [, account, , id] = url.pathname.split('/');
  // Sur la page d'un post, les posts auxquels il répond et les réponses sont aussi affichés :
  // on prend l'article qui contient le lien horodaté vers ce post précis.
  const articles = [...doc.querySelectorAll('article')];
  const own = articles.find((a) => a.querySelector(`a[href$="/status/${id}"] time`)) ?? articles[0];
  return {
    title: `Post de @${account}`,
    content: textOf((own ?? doc).querySelector('[data-testid="tweetText"]')),
  };
}

function instagramPost(doc: Document): Pick<Extracted, 'title' | 'content'> {
  const link = doc.querySelector('article header a[href^="/"]')?.getAttribute('href') ?? '';
  const account = link.split('/').filter(Boolean)[0];
  return {
    title: account ? `Post de @${account}` : 'Post Instagram',
    content: first(textOf(doc.querySelector('article h1')), meta(doc, 'meta[property="og:description"]')),
  };
}

export function extract(doc: Document, rawUrl: string): Extracted {
  const url = checkSupportedUrl(rawUrl);
  if (doc.contentType === 'application/pdf') throw new UnsupportedPageError();

  const kind = detectKind(rawUrl);
  let found: Pick<Extracted, 'title' | 'content'>;
  if (kind === 'video') found = youtube(doc);
  else if (kind === 'post') found = host(url) === 'instagram.com' ? instagramPost(doc) : xPost(doc, url);
  else found = { title: pageTitle(doc), content: mainText(doc) };

  const content = truncate(found.content || textOf(doc.body), MAX_CONTENT);
  if (!content) throw new UnsupportedPageError();
  return { url: rawUrl, kind, title: truncate(found.title || url.hostname, MAX_TITLE), content };
}
