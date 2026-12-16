import { z } from 'zod';
import type { GenerateLog } from './llm.ts';
import { ask, type SearchConfig } from './search.ts';

// Sources reconnues d'un sujet (spec docs/specs/recommandations.md, CA-21).
// L'IA ne donne que des noms. Leur site officiel et leur chaîne YouTube viennent de Wikipédia et de Wikidata, jamais de l'IA.

/** Sources reconnues : sites officiels, et chaînes YouTube officielles. */
export interface Sources {
  sites: string[];
  channels: { id: string; name: string }[];
}

/** Plateformes où n'importe qui publie : leur propre site ne rend pas leurs pages fiables. */
const PLATFORMS = ['youtube.com', 'reddit.com', 'medium.com', 'substack.com', 'wordpress.com', 'blogspot.com', 'blogger.com', 'tumblr.com', 'quora.com',
  'x.com', 'twitter.com', 'facebook.com', 'instagram.com', 'threads.net', 'tiktok.com', 'linkedin.com', 'pinterest.com', 'twitch.tv', 'discord.com',
  'github.com', 'github.io', 'gitlab.com', 'huggingface.co', 'stackoverflow.com', 'dev.to', 'google.com', 'archive.org', 'amazon.com', 'spotify.com'];

const pagesAnswer = z.object({ query: z.object({ pages: z.array(z.object({
  title: z.string(),
  pageprops: z.object({ wikibase_item: z.string().regex(/^Q\d+$/), disambiguation: z.string() }).partial().optional(),
})) }) });
const claims = z.array(z.object({ rank: z.string(), mainsnak: z.object({ datavalue: z.object({ value: z.unknown() }).optional() }) })).default([]);
const entitiesAnswer = z.object({ entities: z.record(z.string(), z.object({
  claims: z.object({ P856: claims, P2397: claims }).partial().default({}), // site officiel, identifiant de chaîne YouTube
})) });

/**
 * Une source est reconnue si elle a un article sur Wikipédia en anglais, dont les règles exigent une notoriété établie.
 * Deux demandes en tout, quel que soit le nombre de noms. Une panne est journalisée : les autres recherches suffisent.
 */
export async function findSources(names: string[], { config, log }: { config: SearchConfig; log: GenerateLog }): Promise<Sources> {
  const sources: Sources = { sites: [], channels: [] };
  if (names.length === 0) return sources;
  try {
    const { query: { pages } } = pagesAnswer.parse(await ask(`${config.wikipediaEn}?${new URLSearchParams({
      action: 'query', titles: joinTitles(names), redirects: '1', prop: 'pageprops', ppprop: 'wikibase_item|disambiguation', format: 'json', formatversion: '2',
    })}`));
    const titles = new Map(pages.flatMap(({ title, pageprops }) =>
      (pageprops?.wikibase_item && pageprops.disambiguation === undefined ? [[pageprops.wikibase_item, title] as const] : [])));
    if (titles.size === 0) return sources;

    const { entities } = entitiesAnswer.parse(await ask(`${config.wikidata}?${new URLSearchParams({
      action: 'wbgetentities', ids: [...titles.keys()].join('|'), props: 'claims', format: 'json',
    })}`));
    for (const [id, name] of titles) {
      const read = (property: 'P856' | 'P2397') => (entities[id]?.claims[property] ?? [])
        .filter(({ rank }) => rank !== 'deprecated').flatMap(({ mainsnak }) => (typeof mainsnak.datavalue?.value === 'string' ? [mainsnak.datavalue.value] : []));
      const site = read('P856').flatMap(officialDomain)[0];
      const channel = read('P2397').find((value) => /^UC[\w-]{22}$/.test(value));
      if (site && !sources.sites.includes(site)) sources.sites.push(site);
      if (channel) sources.channels.push({ id: channel, name });
    }
  } catch (error) {
    log.warn({ search: 'sources', reason: error instanceof z.ZodError ? 'réponse inattendue' : (error as Error).name }, 'échec d’une recherche publique');
  }
  return sources;
}

/** Titres séparés par « | » pour l'API de Wikipédia, qui en accepte 50. */
export const joinTitles = (titles: string[]) => titles.map((title) => title.replace(/[|#<>[\]{}\n]/g, ' ').trim()).filter(Boolean).join('|');

/** Domaine d'un site officiel. Une page sur le site d'un autre (facebook.com/marque) n'en fait pas un site reconnu. */
function officialDomain(value: string): string[] {
  if (!URL.canParse(value)) return [];
  const { protocol, hostname, pathname, port } = new URL(value);
  const domain = hostname.replace(/^www\./, '');
  const isHome = /^\/([a-z]{2}(-[a-z]{2})?\/?)?(index\.\w+)?$/i.test(pathname);
  const isPlatform = PLATFORMS.some((platform) => domain === platform || domain.endsWith(`.${platform}`));
  return /^https?:$/.test(protocol) && !port && isHome && !isPlatform && /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(domain) ? [domain] : [];
}
