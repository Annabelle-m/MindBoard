import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface Page {
  status?: number;
  type?: string;
  body?: string;
  location?: string;
  /** Ne répond jamais : simule un site trop lent. */
  hang?: boolean;
}

/** Démarre un faux site local qui sert des flux et des pages : aucun test ne lit un vrai site. Chemin inconnu : 404. */
export async function startFakeSite() {
  const pages = new Map<string, Page>();
  const requests: string[] = [];
  const server = createServer((req, res) => {
    requests.push(req.url!);
    const page = pages.get(req.url!);
    if (page?.hang) return;
    res.statusCode = page?.status ?? (page ? 200 : 404);
    if (page?.location) res.setHeader('location', page.location);
    res.setHeader('content-type', page?.type ?? 'application/rss+xml; charset=utf-8');
    res.end(page?.body ?? '');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    base,
    pages,
    requests,
    url: (path: string) => `${base}${path}`,
    reset() {
      pages.clear();
      requests.length = 0;
    },
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

/** Flux RSS 2.0 : éléments [titre, lien, date] dans l'ordre donné. */
export function rss(title: string, items: [string, string, string?][], site = 'https://blog.exemple.fr/'): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>${escape(title)}</title><link>${site}</link>
${items.map(([t, link, date]) => `<item><title>${escape(t)}</title><link>${escape(link)}</link>${date ? `<pubDate>${date}</pubDate>` : ''}</item>`).join('\n')}
</channel></rss>`;
}

/** Flux Atom, comme celui d'une chaîne YouTube. */
export function atom(title: string, entries: [string, string, string][], site = 'https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv'): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015">
<title>${escape(title)}</title><link rel="alternate" href="${site}"/>
${entries.map(([t, link, date]) => `<entry><title>${escape(t)}</title><link rel="alternate" href="${escape(link)}"/><published>${date}</published></entry>`).join('\n')}
</feed>`;
}
