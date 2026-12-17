import { setTimeout } from 'node:timers/promises';
import { XMLParser } from 'fast-xml-parser';
import { z } from 'zod';
import { ApiError } from './errors.ts';
import type { Language } from './languages.ts';
import type { GenerateLog } from './llm.ts';
import { joinTitles, type Sources } from './sources.ts';

// Recherches publiques interrogées pour les recommandations (spec docs/specs/recommandations.md).
// Les adresses sont fixes : rien de ce que l'utilisateur ou l'IA écrit ne choisit le serveur appelé.

const TIMEOUT_MS = 8_000;
const RETRY_MS = 2_000;
/** Demandes en même temps à une même recherche : au-delà, elle répond trop lentement. */
const AT_ONCE = 5;
/** Liens gardés par recherche, après le tri des sites vérifiés. */
const RESULTS = 4;
/** Liens gardés par site ou chaîne reconnus. */
const FROM_SOURCE = 6;
/** Articles cités gardés par Wikipédia, toutes pages confondues. */
const CITED = 24;
/** Articles de sources reconnues à partir desquels les recherches de complément ne servent plus. */
const ENOUGH = 5;

export interface SearchConfig {
  peertube: string;
  hackernews: string;
  journalduhacker: string;
  hal: string;
  wikipedia: string;
  wikipediaEn: string;
  wikidata: string;
  youtube: string;
}

export const PUBLIC_SEARCH: SearchConfig = {
  peertube: 'https://sepiasearch.org/api/v1/search/videos',
  hackernews: 'https://hn.algolia.com/api/v1/search',
  journalduhacker: 'https://www.journalduhacker.net/t',
  hal: 'https://api.archives-ouvertes.fr/search/',
  wikipedia: 'https://fr.wikipedia.org/w/api.php',
  wikipediaEn: 'https://en.wikipedia.org/w/api.php',
  wikidata: 'https://www.wikidata.org/w/api.php',
  youtube: 'https://www.youtube.com/feeds/videos.xml',
};

export interface Query {
  /** Dans la langue de l'utilisateur. */
  local: string;
  en: string;
}

export interface SearchWords extends Query, Sources {
  /** Incontournables du sujet, cherchés un par un (CA-19). */
  essentials: Query[];
  /** Langue choisie dans les paramètres : cherchée en plus de l'anglais (CA-26). */
  language: Language;
  /** Un seul mot anglais, sans espace : le Journal du hacker est classé par étiquette. */
  tag: string;
}

export interface Link {
  url: string;
  domain: string;
  title: string;
  kind: 'article' | 'documentation' | 'video' | 'post';
  /** Votes, vues ou page qui cite le lien, quand la recherche les donne : un indice pour l'IA. */
  popularity?: string;
  /** Nom de la chaîne YouTube reconnue d'où il vient : YouTube, lui, ne l'est pas. */
  channel?: string;
  /** Article sur le site d'une source reconnue (CA-25). */
  official?: true;
}
type Found = Pick<Link, 'title' | 'kind' | 'popularity' | 'channel'> & { url: string | null };

interface Engine {
  site: keyof SearchConfig;
  /** Ajouté à l'adresse de la recherche. */
  path?: string;
  params: Record<string, string>;
  /** Liens gardés, RESULTS sinon. */
  max?: number;
  /** Type de lien que cette recherche complète, seulement si les sources reconnues en donnent trop peu (CA-23). */
  fillsIn?: Link['kind'];
  read: (body: unknown) => Found[];
}

const list = <T extends z.ZodType>(item: T) => z.array(item).max(200);
const peertubeAnswer = z.object({ data: list(z.object({ url: z.string(), name: z.string(), views: z.number().nullish() })) });
const hackernewsAnswer = z.object({ hits: list(z.object({ url: z.string().nullish(), title: z.string().nullish(), points: z.number().nullish() })) });
const journalAnswer = list(z.object({ url: z.string(), title: z.string() }));
const halAnswer = z.object({ response: z.object({ docs: list(z.object({ uri_s: z.string(), title_s: z.array(z.string()).min(1) })) }) });
const videoFeed = z.object({ feed: z.object({ entry: list(z.object({ 'yt:videoId': z.string().regex(/^[\w-]{11}$/), title: z.string() })).default([]) }) });
const xml = new XMLParser({ htmlEntities: true, parseTagValue: false, isArray: (name) => name === 'entry' });
const wikipediaAnswer = z.object({ query: z.object({ pages: list(z.object({
  title: z.string(),
  missing: z.boolean().optional(),
  pageprops: z.object({ disambiguation: z.string() }).partial().optional(),
  revisions: z.array(z.object({ slots: z.object({ main: z.object({ content: z.string() }) }) })).optional(),
})) }) });
type WikipediaPage = z.infer<typeof wikipediaAnswer>['query']['pages'][number];

/** Une seule demande pour toutes les pages, ni absentes ni d'homonymie : Wikipédia en refuse plusieurs à la fois (429). */
const wikipediaParams = (titles: string[]) => ({
  action: 'query', titles: joinTitles(titles), redirects: '1', prop: 'pageprops|revisions', ppprop: 'disambiguation',
  rvprop: 'content', rvslots: 'main', format: 'json', formatversion: '2',
});
const readPages = (body: unknown) => wikipediaAnswer.parse(body).query.pages
  .filter(({ missing, pageprops }) => !missing && pageprops?.disambiguation === undefined);

/** Articles de presse et pages cités en référence, une page après l'autre. Pas les liens morts ni payants signalés. */
function citations(pages: WikipediaPage[]): Found[] {
  const cited = pages.map(({ title: page, revisions }) => {
    const source = revisions?.[0]?.slots.main.content ?? '';
    return [...source.matchAll(/\{\{\s*(?:cite (?:web|news|magazine)|lien web|article|cita (?:web|news|noticia)|internetquelle)\s*\|([^{}]*)\}\}/gi)].flatMap(([, body]) => {
      const fields = new Map(body!.replace(/\[\[(?:[^\]|]*\|)?([^\]|]*)\]\]/g, '$1').split('|').map((part) => {
        const [key, ...value] = part.split('=');
        return [key!.trim().toLowerCase(), value.join('=').trim()];
      }));
      const url = fields.get('url') || fields.get('lire en ligne');
      const title = (['title', 'titre', 'título', 'titel', 'titolo'].map((key) => fields.get(key)).find(Boolean) ?? '').replace(/''+|<[^>]*>/g, '');
      const closed = fields.get('url-status') === 'dead' || fields.get('brisé le') || /subscription|payant|abonnement/.test(`${fields.get('url-access')}${fields.get('accès url')}`);
      return url && title && !closed ? [{ url, title, kind: 'article' as const, popularity: `cité par Wikipédia, « ${page} »` }] : [];
    });
  });
  const longest = Math.max(0, ...cited.map((links) => links.length));
  return Array.from({ length: longest }, (_, rank) => cited.flatMap((links) => links[rank] ?? [])).flat();
}

/**
 * Pages dans la langue de l'utilisateur ou en anglais : les résumés et les cours sont de toute façon écrits dans sa langue.
 * Chaque recherche demande beaucoup de résultats, car la plupart ne viennent pas d'un site vérifié.
 */
function engines({ local, en, language, tag, essentials, sites, channels }: SearchWords): Engine[] {
  const readHackernews = (body: unknown): Found[] => hackernewsAnswer.parse(body).hits
    .filter(({ title }) => !/^show hn\b/i.test(title ?? '')) // quelqu'un y présente son propre projet
    .map(({ url, title, points }) =>
    ({ url: url ?? null, title: title ?? '', kind: 'article', ...(points && { popularity: `${points} votes` }) }));
  const videos = (words: string, language: string): Engine => ({
    site: 'peertube',
    params: { search: words, count: '100', nsfw: 'false', languageOneOf: language, sort: '-match' },
    read: (body) => peertubeAnswer.parse(body).data.map(({ url, name, views }) => ({ url, title: name, kind: 'video', ...(views && { popularity: `${views} vues` }) })),
  });
  const everywhere = ({ local, en }: Query): Engine[] => [
    videos(local, language),
    {
      site: 'hackernews',
      // Déjà triés par votes ; sans correction des fautes, qui ramène des mots voisins (« dashi » → « dashing »)
      params: { query: en, tags: 'story', hitsPerPage: '100', numericFilters: 'points>5', typoTolerance: 'false' },
      read: readHackernews,
    },
    videos(en, 'en'),
  ];
  return [
    // Vidéos les plus vues de chaque chaîne reconnue : YouTube les publie dans un flux, dont le nom se déduit de celui de la chaîne
    ...channels.map(({ id, name }): Engine => ({
      site: 'youtube',
      params: { playlist_id: id.replace(/^UC/, 'UULP') },
      max: FROM_SOURCE,
      read: (body) => videoFeed.parse(xml.parse(String(body))).feed.entry.map((entry, i) => ({
        url: `https://www.youtube.com/watch?v=${entry['yt:videoId']}`, title: entry.title, kind: 'video',
        popularity: `${name}, nº ${i + 1} de ses vidéos les plus vues`, channel: name,
      })),
    })),
    // Articles les plus votés de chaque site reconnu : sur le sujet, et dans sa rubrique « research ».
    // Sans ce mot, un laboratoire ne ressort que par ses annonces de produits
    ...sites.flatMap((site) => [`${site} research`, `${site} ${en}`]).map((query): Engine => ({
      site: 'hackernews',
      params: { query, tags: 'story', hitsPerPage: '50', numericFilters: 'points>20', typoTolerance: 'false' },
      max: FROM_SOURCE,
      read: readHackernews,
    })),
    ...(essentials.length > 0 ? (['wikipedia', 'wikipediaEn'] as const).map((site): Engine => ({
      // Articles de référence sur chaque incontournable, quel que soit le domaine : ceux que Wikipédia cite, jamais ses propres pages
      site,
      params: wikipediaParams(essentials.map((query) => (site === 'wikipedia' ? query.local : query.en))),
      max: CITED,
      read: (body) => citations(readPages(body)),
    })) : []),
    ...[...essentials, { local, en }].flatMap(everywhere),
    // 404 pour une étiquette inconnue : ce n'est alors qu'une recherche de moins
    ...(tag && language === 'fr' ? [{
      site: 'journalduhacker' as const,
      path: `/${tag}.json`,
      params: {},
      read: (body: unknown) => journalAnswer.parse(body).map(({ url, title }) => ({ url, title, kind: 'article' as const })),
    }] : []),
    ...(language === 'fr' ? [{
      // Articles scientifiques en français, dont le texte est en accès libre
      site: 'hal' as const,
      params: { q: `title_t:(${local.replace(/[^\p{L}\p{N} ]/gu, ' ').trim()})`, fq: 'docType_s:ART AND submitType_s:file AND language_s:fr', fl: 'uri_s,title_s', rows: '20', wt: 'json' },
      fillsIn: 'article' as const,
      read: (body: unknown) => halAnswer.parse(body).response.docs.map(({ uri_s: url, title_s: titles }) => ({ url, title: titles[0]!, kind: 'article' as const })),
    }] : []),
  ];
}

interface SearchOptions {
  config: SearchConfig;
  /** Choisit les liens utilisables : site vérifié, pas déjà connu. */
  keep: (link: Link) => boolean;
  log: GenerateLog;
}

/** Liens trouvés, en alternant les recherches. Une panne est journalisée ; 503 seulement si aucune n'a répondu (CA-10). */
export async function searchLinks(words: SearchWords, { config, keep, log }: SearchOptions): Promise<Link[]> {
  const asked = engines(words);
  const pending = new Map<string, Promise<unknown>>();
  const queues = new Map<string, Promise<unknown>[]>();
  /** Attend son tour : chaque recherche a AT_ONCE files, une demande suit la précédente de sa file. */
  const inTurn = (site: string, url: string) => {
    const queue = queues.get(site) ?? [];
    const before = queue.at(-AT_ONCE)?.catch(() => {});
    const answer = before ? before.then(() => ask(url)) : ask(url);
    queues.set(site, [...queue, answer]);
    return answer;
  };
  const answers = await Promise.all(asked.map(async ({ site, path = '', params, read }) => {
    try {
      const base = site === 'wikipedia' ? config[site].replace('//fr.', `//${words.language}.`) : config[site];
      const url = `${base}${path}?${new URLSearchParams(params)}`;
      // Deux recherches lisent parfois la même réponse
      if (!pending.has(url)) pending.set(url, inTurn(site, url));
      return read(await pending.get(url)!).flatMap(toLink);
    } catch (error) {
      log.warn({ search: site, reason: error instanceof z.ZodError ? 'réponse inattendue' : (error as Error).name }, 'échec d’une recherche publique');
      return null;
    }
  }));
  if (answers.every((links) => links === null)) {
    throw new ApiError(503, 'SEARCH_UNAVAILABLE', 'Les recherches sont indisponibles pour le moment. Réessayez plus tard.');
  }
  const found = answers.map((links, i) => (links ?? []).filter(keep).slice(0, asked[i]!.max ?? RESULTS));
  // Études de niche : utiles sur un sujet rare, du bruit sur un sujet bien couvert
  const covered = (kind: Link['kind']) => found.filter((_, i) => !asked[i]!.fillsIn).flat().filter((link) => link.kind === kind).length >= ENOUGH;
  asked.forEach(({ fillsIn }, i) => { if (fillsIn && covered(fillsIn)) found[i] = []; });
  return Array.from({ length: Math.max(...found.map((links) => links.length)) }, (_, rank) => found.flatMap((links) => links[rank] ?? [])).flat();
}

export async function ask(url: string, retry = true): Promise<unknown> {
  const response = await fetch(url, {
    headers: { Accept: 'application/json, application/xml', 'User-Agent': 'MindBoard/0.1' },
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 429 && retry) { // trop de demandes : une seconde chance, un peu plus tard
      await setTimeout(RETRY_MS);
      return ask(url, false);
    }
    throw Object.assign(new Error(), { name: `HTTP ${response.status}` });
  }
  return response.headers.get('content-type')?.includes('xml') ? response.text() : response.json();
}

/** Même normalisation que pour une carte (fragment retiré). Seulement en https : une page en clair peut être modifiée en route (CA-17). */
function toLink({ url, title, ...rest }: Found): Link[] {
  if (!url || !URL.canParse(url)) return [];
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.hostname = parsed.hostname.replace(/\.+$/, '');
  // Sur une seule ligne : le titre est une donnée affichée telle quelle, et une ligne du prompt
  const clean = title.replace(/[\s\u0000]+/g, ' ').trim().slice(0, 300).toWellFormed().trim();
  if (parsed.protocol !== 'https:' || parsed.username || parsed.port || parsed.href.length > 2048 || !clean) return [];
  if (/\.pdf$|^\/pdf\//i.test(parsed.pathname)) return []; // l'extension ne sait pas lire un PDF (CA-21)
  return [{ url: parsed.href, domain: parsed.hostname, title: clean, ...rest }];
}
