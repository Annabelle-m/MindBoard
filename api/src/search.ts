import { z } from 'zod';
import { ApiError } from './errors.ts';
import type { GenerateLog } from './llm.ts';

// Recherches publiques interrogées pour les recommandations (spec docs/specs/recommandations.md).
// Les adresses sont fixes : rien de ce que l'utilisateur ou l'IA écrit ne choisit le serveur appelé.

const TIMEOUT_MS = 8_000;
/** Liens gardés par recherche, après le tri des sites vérifiés. */
const RESULTS = 6;

export interface SearchConfig {
  peertube: string;
  hackernews: string;
  journalduhacker: string;
  hal: string;
  wikipedia: string;
}

export const PUBLIC_SEARCH: SearchConfig = {
  peertube: 'https://sepiasearch.org/api/v1/search/videos',
  hackernews: 'https://hn.algolia.com/api/v1/search',
  journalduhacker: 'https://www.journalduhacker.net/t',
  hal: 'https://api.archives-ouvertes.fr/search/',
  wikipedia: 'https://fr.wikipedia.org/w/api.php',
};

export interface SearchWords {
  fr: string;
  en: string;
  /** Un seul mot anglais, sans espace : le Journal du hacker est classé par étiquette. */
  tag: string;
}

export interface Link {
  url: string;
  domain: string;
  title: string;
  kind: 'article' | 'documentation' | 'video' | 'post';
}
type Found = Pick<Link, 'title' | 'kind'> & { url: string | null };

interface Engine {
  site: keyof SearchConfig;
  /** Ajouté à l'adresse de la recherche. */
  path?: string;
  params: Record<string, string>;
  read: (body: unknown) => Found[];
}

const list = <T extends z.ZodType>(item: T) => z.array(item).max(200);
const peertubeAnswer = z.object({ data: list(z.object({ url: z.string(), name: z.string() })) });
const hackernewsAnswer = z.object({ hits: list(z.object({ url: z.string().nullish(), title: z.string().nullish() })) });
const journalAnswer = list(z.object({ url: z.string(), title: z.string() }));
const halAnswer = z.object({ response: z.object({ docs: list(z.object({ uri_s: z.string(), title_s: z.array(z.string()).min(1) })) }) });
const wikipediaAnswer = z.object({ query: z.object({ search: list(z.object({ title: z.string() })) }) });

/**
 * Les pages peuvent être en français ou en anglais : les résumés et les cours sont écrits dans la langue de l'utilisateur.
 * Chaque recherche demande beaucoup de résultats, car la plupart ne viennent pas d'un site vérifié.
 */
function engines({ fr, en, tag }: SearchWords): Engine[] {
  const videos = (words: string, language: string): Engine => ({
    site: 'peertube',
    params: { search: words, count: '100', nsfw: 'false', languageOneOf: language, sort: '-match' },
    read: (body) => peertubeAnswer.parse(body).data.map(({ url, name }) => ({ url, title: name, kind: 'video' })),
  });
  return [
    videos(fr, 'fr'),
    {
      site: 'hackernews',
      params: { query: en, tags: 'story', hitsPerPage: '100', numericFilters: 'points>5' },
      read: (body) => hackernewsAnswer.parse(body).hits.map(({ url, title }) => ({ url: url ?? null, title: title ?? '', kind: 'article' })),
    },
    // 404 pour une étiquette inconnue : ce n'est alors qu'une recherche de moins
    ...(tag ? [{
      site: 'journalduhacker' as const,
      path: `/${tag}.json`,
      params: {},
      read: (body: unknown) => journalAnswer.parse(body).map(({ url, title }) => ({ url, title, kind: 'article' as const })),
    }] : []),
    {
      // Articles scientifiques en français, dont le texte est en accès libre
      site: 'hal',
      params: { q: `title_t:(${fr.replace(/[^\p{L}\p{N} ]/gu, ' ').trim()})`, fq: 'docType_s:ART AND submitType_s:file AND language_s:fr', fl: 'uri_s,title_s', rows: '20', wt: 'json' },
      read: (body) => halAnswer.parse(body).response.docs.map(({ uri_s: url, title_s: titles }) => ({ url, title: titles[0]!, kind: 'article' })),
    },
    videos(en, 'en'),
    {
      site: 'wikipedia',
      params: { action: 'query', list: 'search', srsearch: fr, srlimit: '3', format: 'json' },
      read: (body) => wikipediaAnswer.parse(body).query.search.map(({ title }) =>
        ({ url: `https://fr.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`, title, kind: 'documentation' })),
    },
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
  const answers = await Promise.all(engines(words).map(async ({ site, path = '', params, read }) => {
    try {
      return read(await ask(`${config[site]}${path}?${new URLSearchParams(params)}`)).flatMap(toLink);
    } catch (error) {
      log.warn({ search: site, reason: error instanceof z.ZodError ? 'réponse inattendue' : (error as Error).name }, 'échec d’une recherche publique');
      return null;
    }
  }));
  if (answers.every((links) => links === null)) {
    throw new ApiError(503, 'SEARCH_UNAVAILABLE', 'Les recherches sont indisponibles pour le moment. Réessayez plus tard.');
  }
  const found = answers.map((links) => (links ?? []).filter(keep).slice(0, RESULTS));
  return Array.from({ length: RESULTS }, (_, rank) => found.flatMap((links) => links[rank] ?? [])).flat();
}

async function ask(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'MindBoard/0.1' },
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw Object.assign(new Error(), { name: `HTTP ${response.status}` });
  }
  return response.json();
}

/** Même normalisation que pour une carte (fragment retiré). Seulement en https : une page en clair peut être modifiée en route (CA-17). */
function toLink({ url, title, kind }: Found): Link[] {
  if (!url || !URL.canParse(url)) return [];
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.hostname = parsed.hostname.replace(/\.+$/, '');
  // Sur une seule ligne : le titre est une donnée affichée telle quelle, et une ligne du prompt
  const clean = title.replace(/[\s\u0000]+/g, ' ').trim().slice(0, 300).toWellFormed().trim();
  if (parsed.protocol !== 'https:' || parsed.username || parsed.port || parsed.href.length > 2048 || !clean) return [];
  return [{ url: parsed.href, domain: parsed.hostname, title: clean, kind }];
}
