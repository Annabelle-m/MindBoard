import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { SearchConfig } from '../../src/search.ts';

type Engine = 'wikipedia' | 'hackernews' | 'dev' | 'peertube' | 'youtube';

/** Démarre un faux serveur pour les recherches publiques : aucun test n'appelle les vraies. Une panne (500) par défaut. */
export async function startFakeSearch() {
  const requests: { engine: Engine; params: URLSearchParams; url: string; headers: Record<string, unknown> }[] = [];
  const replies: Partial<Record<Engine, object>> = {};
  const server = createServer((req, res) => {
    const url = new URL(req.url!, 'http://localhost');
    const engine = url.pathname.split('/')[1] as Engine;
    requests.push({ engine, params: url.searchParams, url: req.url!, headers: req.headers });
    res.statusCode = replies[engine] ? 200 : 500;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(replies[engine] ?? {}));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const config: SearchConfig = {
    wikipedia: `${base}/wikipedia`, hackernews: `${base}/hackernews`, dev: `${base}/dev`, peertube: `${base}/peertube`, youtube: `${base}/youtube`,
  };
  return {
    requests,
    replies,
    config,
    /** Répond partout sans résultat, sauf Hacker News, qui renvoie ces liens. */
    links(...urls: string[]) {
      Object.assign(replies, {
        wikipedia: { query: { search: [] } }, dev: [], peertube: { data: [] }, youtube: { items: [] },
        hackernews: { hits: urls.map((url, i) => ({ url, title: `Titre ${i + 1}` })) },
      });
    },
    reset() {
      requests.length = 0;
      for (const engine of Object.keys(replies) as Engine[]) delete replies[engine];
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
