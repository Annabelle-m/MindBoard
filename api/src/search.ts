import { z } from 'zod';
import { ApiError } from './errors.ts';
import type { GenerateLog } from './llm.ts';

// Recherches publiques interrogées pour les recommandations (spec docs/specs/recommandations.md).
// Les adresses sont fixes : rien de ce que l'utilisateur ou l'IA écrit ne choisit le serveur appelé.

const TIMEOUT_MS = 8_000;
const RESULTS = 6;

export interface SearchConfig {
  wikipedia: string;
  hackernews: string;
  dev: string;
  peertube: string;
  youtube: string;
  /** Sans clé, YouTube n'est pas interrogé. */
  youtubeApiKey?: string;
}

export const PUBLIC_SEARCH: SearchConfig = {
  wikipedia: 'https://fr.wikipedia.org/w/api.php',
  hackernews: 'https://hn.algolia.com/api/v1/search',
  dev: 'https://dev.to/api/articles',
  peertube: 'https://sepiasearch.org/api/v1/search/videos',
  youtube: 'https://www.googleapis.com/youtube/v3/search',
};

export interface SearchWords {
  fr: string;
  en: string;
  /** Un seul mot, sans espace : les posts de DEV sont classés par étiquette. */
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
  params: Record<string, string>;
  headers?: Record<string, string>;
  read: (body: unknown) => Found[];
}

const list = <T extends z.ZodType>(item: T) => z.array(item).max(100);
const wikipediaAnswer = z.object({ query: z.object({ search: list(z.object({ title: z.string() })) }) });
const hackernewsAnswer = z.object({ hits: list(z.object({ url: z.string().nullish(), title: z.string().nullish() })) });
const devAnswer = list(z.object({ url: z.string(), title: z.string() }));
const peertubeAnswer = z.object({ data: list(z.object({ url: z.string(), name: z.string() })) });
const youtubeAnswer = z.object({ items: list(z.object({ id: z.object({ videoId: z.string() }), snippet: z.object({ title: z.string() }) })) });

function engines({ fr, en, tag }: SearchWords, youtubeApiKey: string | undefined): Partial<Record<keyof SearchConfig, Engine>> {
  const size = String(RESULTS);
  return {
    ...(youtubeApiKey && {
      youtube: {
        params: { part: 'snippet', type: 'video', q: fr, relevanceLanguage: 'fr', safeSearch: 'strict', maxResults: size },
        headers: { 'X-Goog-Api-Key': youtubeApiKey }, // en en-tête : une adresse finit dans les journaux
        read: (body: unknown) => youtubeAnswer.parse(body).items.map(({ id, snippet }) =>
          ({ url: `https://www.youtube.com/watch?v=${id.videoId}`, title: decodeEntities(snippet.title), kind: 'video' as const })),
      },
    }),
    peertube: {
      params: { search: fr, count: size, nsfw: 'false', languageOneOf: 'fr', sort: '-match' },
      read: (body) => peertubeAnswer.parse(body).data.map(({ url, name }) => ({ url, title: name, kind: 'video' })),
    },
    hackernews: {
      params: { query: en, tags: 'story', hitsPerPage: size },
      read: (body) => hackernewsAnswer.parse(body).hits.map(({ url, title }) =>
        ({ url: url ?? null, title: title ?? '', kind: /^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(url ?? '') ? 'video' : 'article' })),
    },
    ...(tag && {
      dev: {
        params: { tag, per_page: size, top: '365' },
        read: (body: unknown) => devAnswer.parse(body).map(({ url, title }) => ({ url, title, kind: 'post' as const })),
      },
    }),
    wikipedia: {
      params: { action: 'query', list: 'search', srsearch: fr, srlimit: '3', format: 'json' },
      read: (body) => wikipediaAnswer.parse(body).query.search.map(({ title }) =>
        ({ url: `https://fr.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`, title, kind: 'documentation' })),
    },
  };
}

/** Liens trouvés, en alternant les recherches. Une panne est journalisée ; 503 seulement si aucune n'a répondu (CA-10). */
export async function searchLinks(words: SearchWords, config: SearchConfig, log: GenerateLog): Promise<Link[]> {
  const asked = Object.entries(engines(words, config.youtubeApiKey)) as [keyof SearchConfig, Engine][];
  const answers = await Promise.all(asked.map(async ([name, engine]) => {
    try {
      return engine.read(await ask(`${config[name]}?${new URLSearchParams(engine.params)}`, engine.headers)).flatMap(toLink);
    } catch (error) {
      log.warn({ search: name, reason: error instanceof z.ZodError ? 'réponse inattendue' : (error as Error).name }, 'échec d’une recherche publique');
      return null;
    }
  }));
  const found = answers.filter((links) => links !== null);
  if (found.length === 0) throw new ApiError(503, 'SEARCH_UNAVAILABLE', 'Les recherches sont indisponibles pour le moment. Réessayez plus tard.');
  return Array.from({ length: RESULTS }, (_, rank) => found.flatMap((links) => links[rank] ?? [])).flat();
}

async function ask(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'MindBoard/0.1', ...headers },
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw Object.assign(new Error(), { name: `HTTP ${response.status}` });
  }
  return response.json();
}

/** Même normalisation que pour une carte (fragment retiré). Un résultat inutilisable est ignoré (CA-8). */
function toLink({ url, title, kind }: Found): Link[] {
  if (!url || !URL.canParse(url)) return [];
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.hostname = parsed.hostname.replace(/\.+$/, '');
  // Sur une seule ligne : le titre est une donnée affichée telle quelle, et une ligne du prompt
  const clean = title.replace(/[\s\u0000]+/g, ' ').trim().slice(0, 300).toWellFormed().trim();
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.href.length > 2048 || !clean) return [];
  return [{ url: parsed.href, domain: parsed.hostname, title: clean, kind }];
}

/** YouTube renvoie ses titres échappés pour le HTML. */
const ENTITIES: Record<string, string> = { '&amp;': '&', '&quot;': '"', '&#39;': "'", '&lt;': '<', '&gt;': '>' };
const decodeEntities = (value: string) => value.replace(/&(?:amp|quot|#39|lt|gt);/g, (entity) => ENTITIES[entity]!);
