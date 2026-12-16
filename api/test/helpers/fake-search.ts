import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { SearchConfig } from '../../src/search.ts';

type Engine = keyof SearchConfig;

/** Démarre un faux serveur pour les recherches publiques : aucun test n'appelle les vraies. Une panne (500) par défaut. */
export async function startFakeSearch() {
  const requests: { engine: Engine; params: URLSearchParams; path: string }[] = [];
  const replies: Partial<Record<Engine, object | string>> = {};
  const server = createServer((req, res) => {
    const url = new URL(req.url!, 'http://localhost');
    const engine = url.pathname.split('/')[1] as Engine;
    requests.push({ engine, params: url.searchParams, path: url.pathname });
    res.statusCode = replies[engine] ? 200 : 500;
    const reply = replies[engine] ?? {};
    res.setHeader('content-type', typeof reply === 'string' ? 'text/xml; charset=UTF-8' : 'application/json');
    res.end(typeof reply === 'string' ? reply : JSON.stringify(reply));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const config = Object.fromEntries((['peertube', 'hackernews', 'journalduhacker', 'hal', 'wikipedia', 'wikipediaEn', 'wikidata', 'youtube'] satisfies Engine[])
    .map((engine) => [engine, `${base}/${engine}`])) as unknown as SearchConfig;
  return {
    requests,
    replies,
    config,
    /** Toutes les recherches répondent. « Titre 1 », « Titre 2 »… : les vidéos viennent de PeerTube, le reste de Hacker News. */
    links(...urls: string[]) {
      const found = urls.map((url, i) => ({ url, title: `Titre ${i + 1}` }));
      const isVideo = ({ url }: { url: string }) => url.includes('/videos/');
      Object.assign(replies, {
        wikipedia: { query: { pages: [] } }, journalduhacker: [], hal: { response: { docs: [] } },
        peertube: { data: found.filter(isVideo).map(({ url, title }) => ({ url, name: title })) },
        hackernews: { hits: found.filter((link) => !isVideo(link)) },
      });
    },
    reset() {
      requests.length = 0;
      for (const engine of Object.keys(replies) as Engine[]) delete replies[engine];
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
