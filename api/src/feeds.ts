// Lecture des flux RSS et Atom de Mes Favoris (spec docs/specs/favoris.md).
// L'adresse vient de l'utilisateur : l'API ne contacte qu'une adresse publique (CA-6), avec une limite de durée et de taille (CA-2).
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { XMLParser } from 'fast-xml-parser';
import { ApiError } from './errors.ts';

const TIMEOUT_MS = 8_000;
/** Vérification qu'un lien existe encore. */
const CHECK_MS = 5_000;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;
/** Éléments gardés par flux : les plus récents. */
export const ITEMS_PER_FEED = 30;

export interface FeedItem {
  url: string;
  title: string;
  kind: 'article' | 'video';
  publishedAt: Date;
}

export interface Feed {
  title: string;
  siteUrl: string | null;
  items: FeedItem[];
}

export interface FeedOptions {
  /** Adresse IP qu'on accepte de contacter. Par défaut : une adresse publique. Les tests autorisent leur faux site local. */
  isAllowed?: (ip: string) => boolean;
}

export const addressNotAllowed = () =>
  new ApiError(422, 'ADDRESS_NOT_ALLOWED', 'Cette adresse ne désigne pas un site public.');
export const feedUnavailable = () =>
  new ApiError(502, 'FEED_UNAVAILABLE', 'Le site n’a pas répondu correctement. Réessayez plus tard.');
export const noFeed = () =>
  new ApiError(422, 'NO_FEED', 'Aucun flux RSS ou Atom à cette adresse.');

// ---------------------------------------------------------------------------
// Adresses publiques (CA-6)
// ---------------------------------------------------------------------------

const RESERVED = new net.BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) RESERVED.addSubnet(address, prefix, 'ipv4');
for (const [address, prefix] of [
  ['::', 127], ['64:ff9b::', 96], ['100::', 64], ['2001::', 23], ['2001:db8::', 32], ['2002::', 16],
  ['fc00::', 7], ['fe80::', 10], ['ff00::', 8],
] as const) RESERVED.addSubnet(address, prefix, 'ipv6');

/** Une adresse IPv4 écrite en IPv6 (::ffff:7f00:1) est refusée en bloc, plutôt que d'en vérifier la partie IPv4. */
export const isPublicAddress = (ip: string) =>
  net.isIPv6(ip) ? !/^::ffff:/i.test(ip) && !RESERVED.check(ip, 'ipv6') : !RESERVED.check(ip, 'ipv4');

/**
 * Résolution DNS vérifiée, passée à http.request : le contrôle porte sur l'adresse réellement contactée,
 * pas sur une première résolution qu'un nom pourrait changer entre-temps (DNS rebinding).
 */
function checkedLookup(isAllowed: (ip: string) => boolean): net.LookupFunction {
  return (hostname, options, callback) => {
    dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) return callback(error, '', 4);
      if (addresses.length === 0 || addresses.some(({ address }) => !isAllowed(address))) {
        return callback(Object.assign(new Error('adresse refusée'), { code: 'ADDRESS_NOT_ALLOWED' }), '', 4);
      }
      if ((options as dns.LookupOptions).all) return (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, addresses);
      callback(null, addresses[0]!.address, addresses[0]!.family);
    });
  };
}

interface Response {
  url: string;
  type: string;
  text: string;
}

/** Lit une adresse publique : 3 redirections au plus, chacune revérifiée ; 8 s et 2 Mo au plus (CA-2, CA-6). */
export async function fetchPublic(input: string, { isAllowed = isPublicAddress }: FeedOptions = {}): Promise<Response> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = new URL(input);
  for (let redirects = 0; ; redirects++) {
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw noFeed();
    const host = url.hostname.replace(/^\[|\]$/g, '');
    // Une adresse IP écrite telle quelle ne passe pas par la résolution DNS
    if (net.isIP(host) && !isAllowed(host)) throw addressNotAllowed();
    const answer = await get(url, checkedLookup(isAllowed), signal);
    if (answer.location === undefined) return { url: url.href, type: answer.type, text: answer.text };
    if (redirects >= MAX_REDIRECTS || !URL.canParse(answer.location, url.href)) throw feedUnavailable();
    url = new URL(answer.location, url);
  }
}

function get(url: URL, lookup: net.LookupFunction, signal: AbortSignal): Promise<{ location?: string; type: string; text: string }> {
  return new Promise((resolve, reject) => {
    const request = (url.protocol === 'https:' ? https : http).request(url, {
      lookup,
      signal,
      headers: {
        Accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, text/html;q=0.8, */*;q=0.5',
        'User-Agent': 'MindBoard/0.1 (lecteur de flux)',
      },
    }, (response) => {
      const status = response.statusCode ?? 0;
      if (status >= 300 && status < 400 && response.headers.location) {
        response.resume();
        return resolve({ location: response.headers.location, type: '', text: '' });
      }
      if (status < 200 || status >= 300) {
        response.resume();
        return reject(feedUnavailable());
      }
      const chunks: Buffer[] = [];
      let size = 0;
      const type = response.headers['content-type'] ?? '';
      const isPage = /html/i.test(type);
      const finish = () => resolve({ type, text: decode(Buffer.concat(chunks)) });
      response.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_BYTES) {
          if (!isPage) return request.destroy(feedUnavailable());
          // Une page annonce son flux dans son en-tête : la fin ne sert pas (une chaîne YouTube approche les 2 Mo)
          finish();
          return request.destroy();
        }
        chunks.push(chunk);
      });
      response.on('end', finish);
      response.on('error', reject);
    });
    request.on('error', (error: Error & { code?: string }) =>
      reject(error.code === 'ADDRESS_NOT_ALLOWED' ? addressNotAllowed() : error instanceof ApiError ? error : feedUnavailable()));
    request.end();
  });
}

/** Vrai si la page n'existe plus (404, 410) ou si son site a disparu. Un refus ou une lenteur ne prouvent rien : faux. */
export async function linkIsGone(input: string, { isAllowed = isPublicAddress }: FeedOptions = {}): Promise<boolean> {
  const signal = AbortSignal.timeout(CHECK_MS);
  let url = new URL(input);
  try {
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
      const host = url.hostname.replace(/^\[|\]$/g, '');
      if (!['http:', 'https:'].includes(url.protocol) || (net.isIP(host) && !isAllowed(host))) return true;
      const { status, location } = await new Promise<{ status: number; location?: string }>((resolve, reject) => {
        const request = (url.protocol === 'https:' ? https : http).request(url, {
          lookup: checkedLookup(isAllowed), signal, headers: { Accept: 'text/html', 'User-Agent': 'MindBoard/0.1' },
        }, (response) => {
          resolve({ status: response.statusCode ?? 0, location: response.headers.location });
          response.destroy(); // le contenu ne sert pas
        });
        request.on('error', reject);
        request.end();
      });
      if (status < 300 || status >= 400 || !location || !URL.canParse(location, url.href)) return status === 404 || status === 410;
      url = new URL(location, url);
    }
    return false;
  } catch (error) {
    return ['ENOTFOUND', 'ADDRESS_NOT_ALLOWED'].includes((error as { code?: string }).code ?? '');
  }
}

/** UTF-8, sauf si la déclaration XML annonce un autre encodage connu. */
function decode(bytes: Buffer): string {
  const declared = /^\s*<\?xml[^>]*encoding=["']([\w-]+)["']/i.exec(bytes.subarray(0, 200).toString('latin1'))?.[1];
  try {
    return new TextDecoder(declared ?? 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

// ---------------------------------------------------------------------------
// Lecture d'un flux (CA-11)
// ---------------------------------------------------------------------------

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  // Entités XML standard et numériques seulement : une entité externe fait échouer la lecture, une entité interne n'est pas développée
  processEntities: true,
  htmlEntities: true,
  parseTagValue: false,
  parseAttributeValue: false,
  isArray: (name) => ['item', 'entry', 'link'].includes(name),
});

type Node = Record<string, unknown>;
const isNode = (value: unknown): value is Node => typeof value === 'object' && value !== null && !Array.isArray(value);

const HTML_ENTITIES: Record<string, string> = { lt: '<', gt: '>', quot: '"', '#39': "'", amp: '&' };

/** Texte d'un nœud (un titre Atom peut porter des attributs), sur une ligne, sans balise, 300 caractères au plus. */
function text(value: unknown): string {
  let raw = typeof value === 'string' ? value : isNode(value) && typeof value['#text'] === 'string' ? value['#text'] : '';
  // Titre Atom de type html : ses balises arrivent échappées une seconde fois
  if (isNode(value) && value['@type'] === 'html') raw = raw.replace(/&(lt|gt|quot|#39|amp);/g, (_, name: string) => HTML_ENTITIES[name]!);
  return raw.replace(/<[^>]*>/g, ' ').replace(/[\s\u0000]+/g, ' ').trim().slice(0, 300).toWellFormed().trim();
}

/** Adresse http(s) résolue par rapport au flux, sans fragment ; null si inutilisable. */
export function cleanUrl(value: unknown, base: string): string | null {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw || !URL.canParse(raw, base)) return null;
  const url = new URL(raw, base);
  url.hash = '';
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href.length > 2048) return null;
  return url.href;
}

/** Lien d'un élément : texte (RSS), ou balise link alternate (Atom), ou guid permanent. */
function linkOf(node: Node, base: string): string | null {
  for (const link of (node.link as unknown[] | undefined) ?? []) {
    if (typeof link === 'string' || (isNode(link) && typeof link['#text'] === 'string' && !link['@href'])) {
      const found = cleanUrl(text(link), base);
      if (found) return found;
    } else if (isNode(link) && (link['@rel'] === undefined || link['@rel'] === 'alternate')) {
      const found = cleanUrl(link['@href'], base);
      if (found) return found;
    }
  }
  const guid = node.guid;
  if (isNode(guid) && guid['@isPermaLink'] === 'false') return null;
  return cleanUrl(text(guid), base);
}

const VIDEO = /^https?:\/\/((www|m)\.)?(youtube\.com|youtu\.be)\//;

/** Flux RSS 2.0, RSS 1.0 (RDF) ou Atom ; null si le texte n'en est pas un. */
export function parseFeed(xml: string, feedUrl: string): Feed | null {
  let root: Node;
  try {
    root = parser.parse(xml) as Node;
  } catch {
    return null;
  }
  const rss = isNode(root.rss) && isNode(root.rss.channel) ? root.rss.channel : null;
  const rdf = isNode(root['rdf:RDF']) ? root['rdf:RDF'] : null;
  const atom = isNode(root.feed) ? root.feed : null;
  const channel = rss ?? (rdf && isNode(rdf.channel) ? rdf.channel : null) ?? atom;
  if (!channel) return null;
  const entries = ((rss?.item ?? rdf?.item ?? atom?.entry) as unknown[] | undefined) ?? [];

  const now = Date.now();
  const seen = new Set<string>();
  const items: FeedItem[] = [];
  for (const entry of entries) {
    if (!isNode(entry)) continue;
    const url = linkOf(entry, feedUrl);
    const title = text(entry.title);
    if (!url || !title || seen.has(url)) continue;
    seen.add(url);
    const date = Date.parse(text(entry.pubDate ?? entry.published ?? entry.updated ?? entry['dc:date']));
    // Date absente, illisible ou à venir : la date de lecture, pour qu'un élément ne reste pas épinglé en tête
    const publishedAt = new Date(Number.isNaN(date) || date > now ? now : date);
    items.push({ url, title, kind: VIDEO.test(url) ? 'video' : 'article', publishedAt });
  }
  items.sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());

  const siteUrl = linkOf({ link: channel.link }, feedUrl);
  return {
    title: text(channel.title) || new URL(siteUrl ?? feedUrl).hostname,
    siteUrl: siteUrl === feedUrl ? null : siteUrl,
    items: items.slice(0, ITEMS_PER_FEED),
  };
}

// ---------------------------------------------------------------------------
// Flux annoncé par une page (CA-1)
// ---------------------------------------------------------------------------

const FEED_TYPES = ['application/rss+xml', 'application/atom+xml'];
const YOUTUBE_CHANNEL = /^https?:\/\/((www|m)\.)?youtube\.com\/channel\/(UC[\w-]{22})(\/|$)/;
const youtubeFeed = (channelId: string) => `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;

function attributes(tag: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const [, name, , double, single, bare] of tag.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    found.set(name!.toLowerCase(), (double ?? single ?? bare ?? '').replaceAll('&amp;', '&'));
  }
  return found;
}

/** Flux annoncés par une page HTML, dans l'ordre ; ceux des commentaires en dernier. YouTube : flux de la chaîne. */
export function findFeedLinks(html: string, pageUrl: string): string[] {
  const channel = YOUTUBE_CHANNEL.exec(pageUrl)?.[3];
  if (channel) return [youtubeFeed(channel)];

  const isYoutube = /^https?:\/\/((www|m)\.)?youtube\.com\//.test(pageUrl);
  const found: { url: string; comments: boolean }[] = [];
  // YouTube place son flux loin dans la page, après ses données
  for (const [tag] of (isYoutube ? html : html.slice(0, 512 * 1024)).matchAll(/<link\b[^>]*>/gi)) {
    const attrs = attributes(tag);
    const rel = (attrs.get('rel') ?? '').toLowerCase().split(/\s+/);
    if (!rel.includes('alternate') || !FEED_TYPES.includes((attrs.get('type') ?? '').toLowerCase().trim())) continue;
    const url = cleanUrl(attrs.get('href'), pageUrl);
    if (url && !found.some((f) => f.url === url)) {
      found.push({ url, comments: /comment/i.test(`${attrs.get('title') ?? ''} ${url}`) });
    }
  }
  const links = [...found.filter((f) => !f.comments), ...found.filter((f) => f.comments)].map((f) => f.url);
  if (links.length === 0 && isYoutube) {
    // Page d'une vidéo : la chaîne de la vidéo est la première citée par les données de la page
    const id = /"channelId":"(UC[\w-]{22})"/.exec(html)?.[1];
    if (id) return [youtubeFeed(id)];
  }
  return links;
}

/** Lit l'adresse donnée : un flux, ou une page qui en annonce un (CA-1, CA-2). `feedUrl` est l'adresse finale du flux. */
export async function discoverFeed(input: string, options: FeedOptions, isBlocked: (url: string) => Promise<boolean>): Promise<Feed & { feedUrl: string }> {
  const page = await fetchPublic(input, options);
  const direct = parseFeed(page.text, page.url);
  if (direct) return { ...direct, feedUrl: page.url };
  if (!/html/i.test(page.type) && !/^\s*(<!doctype html|<html)/i.test(page.text)) throw noFeed();

  const [link] = findFeedLinks(page.text, page.url);
  if (!link) return guessFeed(page.url, options, isBlocked);
  if (await isBlocked(link)) throw domainBlocked();
  const answer = await fetchPublic(link, options);
  const feed = parseFeed(answer.text, answer.url);
  if (!feed) throw noFeed();
  return { ...feed, feedUrl: answer.url };
}

export const domainBlocked = () => new ApiError(422, 'DOMAIN_BLOCKED', 'Ce site n’autorise pas la réutilisation de son contenu.');

/** Adresses habituelles d'un flux, quand la page n'en annonce pas. */
const USUAL_PATHS = ['feed', 'rss', 'rss.xml', 'feed.xml', 'atom.xml', 'index.xml'];

/** Essaie les adresses habituelles, sous la page donnée puis à la racine du site. Le premier vrai flux est suivi. */
async function guessFeed(pageUrl: string, options: FeedOptions, isBlocked: (url: string) => Promise<boolean>): Promise<Feed & { feedUrl: string }> {
  const { origin, pathname } = new URL(pageUrl);
  const bases = new Set([`${origin}${pathname.replace(/\/*$/, '/')}`, `${origin}/`]);
  for (const base of bases) {
    const answers = await Promise.all(USUAL_PATHS.map(async (path) => {
      try {
        const answer = await fetchPublic(`${base}${path}`, options);
        const feed = parseFeed(answer.text, answer.url);
        return feed && !await isBlocked(answer.url) ? { ...feed, feedUrl: answer.url } : null;
      } catch {
        return null;
      }
    }));
    const found = answers.find((feed) => feed !== null);
    if (found) return found;
  }
  throw noFeed();
}
