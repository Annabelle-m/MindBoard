// Flux à suivre sur la page ouverte (A-10, spec docs/specs/favoris.md, CA-12). Exécuté dans l'onglet, sans appel réseau.

export interface DetectedFeed {
  /** Adresse du flux ; null quand seule l'API peut la trouver, en relisant la page. */
  url: string | null;
  youtube: boolean;
}

const FEED_TYPES = ['application/rss+xml', 'application/atom+xml'];
const CHANNEL_ID = /^UC[\w-]{22}$/;
const youtubeFeed = (channelId: string) => `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;

function httpUrl(href: string | null, base: string): string | null {
  if (!href || !URL.canParse(href, base)) return null;
  const url = new URL(href, base);
  url.hash = '';
  return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
}

/** Chaîne de la vidéo affichée. YouTube change de vidéo sans recharger la page : seules les données de cette vidéo comptent. */
function youtubeChannel(doc: Document, url: URL): string | null {
  const fromPath = /^\/channel\/(UC[\w-]{22})(\/|$)/.exec(url.pathname)?.[1];
  if (fromPath) return fromPath;
  const meta = doc.querySelector('meta[itemprop="channelId"]')?.getAttribute('content') ?? '';
  if (CHANNEL_ID.test(meta)) return meta;
  const videoId = url.searchParams.get('v');
  if (!videoId) return null;
  for (const script of doc.querySelectorAll('script')) {
    const text = script.textContent ?? '';
    const found = /"videoDetails":\{"videoId":"([\w-]{11})"[^]{0,4000}?"channelId":"(UC[\w-]{22})"/.exec(text);
    if (found && found[1] === videoId) return found[2]!;
  }
  return null;
}

export function findFeed(doc: Document, pageUrl: string): DetectedFeed | null {
  const url = new URL(pageUrl);
  if (/^((www|m)\.)?youtube\.com$/.test(url.hostname)) {
    const channel = youtubeChannel(doc, url);
    if (channel) return { url: youtubeFeed(channel), youtube: true };
    // Sur une vidéo, le flux du <head> peut être celui d'une chaîne visitée avant : l'API relira la page
    if (url.pathname === '/watch') return { url: null, youtube: true };
  }
  const links = [...doc.querySelectorAll('link[rel~="alternate" i][type]')]
    .filter((link) => FEED_TYPES.includes(link.getAttribute('type')!.trim().toLowerCase()))
    .map((link) => ({ url: httpUrl(link.getAttribute('href'), pageUrl), comments: /comment/i.test(`${link.getAttribute('title') ?? ''} ${link.getAttribute('href')}`) }))
    .filter((link) => link.url !== null);
  const best = links.find((link) => !link.comments) ?? links[0];
  if (best) return { url: best.url, youtube: url.hostname.endsWith('youtube.com') };
  return url.hostname.endsWith('youtube.com') ? { url: null, youtube: true } : null;
}
