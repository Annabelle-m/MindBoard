import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { createPool } from '../src/db.ts';
import { saveRefresh } from '../src/subscriptions.ts';
import { asOwner, testConfig } from './helpers/db.ts';
import { atom, rss, startFakeSite } from './helpers/fake-site.ts';
import { createSession, type Session } from './helpers/session.ts';

// Spec : docs/specs/favoris.md
const { database, jwtSecret, llmEncryptionKey } = testConfig();
const pool = createPool(database);
const site = await startFakeSite();
// Le faux site écoute sur 127.0.0.1 : seule cette adresse est permise ici (CA-6 est vérifié à part)
const app = buildApp({ pool, jwtSecret, llmEncryptionKey, feeds: { isAllowed: (ip) => ip === '127.0.0.1' } });
let ana: Session;
let tom: Session;

beforeAll(async () => {
  ana = await createSession(app, 'ana');
  tom = await createSession(app, 'tom');
});
beforeEach(async () => {
  site.reset();
  await pool.query('DELETE FROM subscriptions'); // et leurs éléments, en cascade
  await pool.query('DELETE FROM cards');
});
afterAll(async () => {
  await app.close();
  await pool.end();
  await site.close();
});

const BLOG = [
  ['Deuxième article', 'https://blog.exemple.fr/2', 'Tue, 15 Dec 2026 10:00:00 GMT'],
  ['Premier article', 'https://blog.exemple.fr/1', 'Mon, 14 Dec 2026 10:00:00 GMT'],
] as [string, string, string][];
const serveBlog = (items = BLOG, title = 'Le blog') => site.pages.set('/feed.xml', { body: rss(title, items) });
const subscribe = (user: Session, url = site.url('/feed.xml')) => user.request('POST', '/subscriptions', { url });
const items = async () => (await pool.query('SELECT url, title, kind, published_at FROM feed_items ORDER BY published_at DESC, id')).rows;
const count = async (table: 'subscriptions' | 'feed_items') => (await pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;
const feed = (user: Session, query = '') => user.request('GET', `/feed${query}`);
const refresh = (user: Session, payload?: object) => user.request('POST', '/subscriptions/refresh', payload);
/** Rend un abonnement à relire, comme s'il avait été lu il y a une heure. */
const age = (id: number) => asOwner((client) => client.query("UPDATE subscriptions SET refreshed_at = now() - interval '1 hour' WHERE id = $1", [id]));

describe('POST /subscriptions', () => {
  it('CA-1 : abonne à un flux RSS, avec son titre et ses éléments, dans l’ordre de publication', async () => {
    serveBlog();
    const res = await subscribe(ana);
    expect(res.statusCode).toBe(201);
    expect(res.json().subscription).toMatchObject({
      title: 'Le blog', feed_url: site.url('/feed.xml'), site_url: 'https://blog.exemple.fr/', kind: 'rss',
    });
    expect(res.json().subscription.refreshed_at).not.toBeNull();
    expect(await items()).toEqual([
      { url: 'https://blog.exemple.fr/2', title: 'Deuxième article', kind: 'article', published_at: new Date('2026-12-15T10:00:00Z') },
      { url: 'https://blog.exemple.fr/1', title: 'Premier article', kind: 'article', published_at: new Date('2026-12-14T10:00:00Z') },
    ]);
  });

  it('CA-1 : une page qui annonce un flux mène à ce flux', async () => {
    serveBlog();
    site.pages.set('/', {
      type: 'text/html; charset=utf-8',
      body: `<!doctype html><html><head><title>Accueil</title>
        <link rel="alternate" type="application/rss+xml" title="Commentaires" href="/comments.xml">
        <link rel="alternate stylesheet" href="/x.css">
        <link type="application/rss+xml" rel="alternate" title="Articles" href="/feed.xml">
      </head><body></body></html>`,
    });
    site.pages.set('/comments.xml', { body: rss('Commentaires', []) });
    const res = await subscribe(ana, site.url('/'));
    expect(res.statusCode).toBe(201);
    expect(res.json().subscription).toMatchObject({ title: 'Le blog', feed_url: site.url('/feed.xml') });
  });

  it('CA-1 : une chaîne YouTube donne des vidéos', async () => {
    site.pages.set('/feeds/videos.xml?channel_id=UCabcdefghijklmnopqrstuv', {
      type: 'text/xml; charset=UTF-8',
      body: atom('Ma chaîne', [['Une vidéo & co', 'https://www.youtube.com/watch?v=abc123', '2026-12-10T08:00:00+00:00']]),
    });
    const res = await subscribe(ana, site.url('/feeds/videos.xml?channel_id=UCabcdefghijklmnopqrstuv'));
    expect(res.statusCode).toBe(201);
    expect(res.json().subscription).toMatchObject({ title: 'Ma chaîne', kind: 'rss', site_url: 'https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv' });
    expect(await items()).toEqual([
      { url: 'https://www.youtube.com/watch?v=abc123', title: 'Une vidéo & co', kind: 'video', published_at: new Date('2026-12-10T08:00:00Z') },
    ]);
  });

  it('CA-1 : adresse absente, invalide, non http ou champ inconnu → 400, rien n’est écrit', async () => {
    for (const payload of [{}, { url: 'pas une adresse' }, { url: 'ftp://exemple.fr/feed' }, { url: 'javascript:alert(1)' },
      { url: `https://exemple.fr/${'a'.repeat(2050)}` }, { url: site.url('/feed.xml'), extra: 1 }]) {
      const res = await ana.request('POST', '/subscriptions', payload);
      expect(res.statusCode, JSON.stringify(payload).slice(0, 60)).toBe(400);
    }
    expect(site.requests).toEqual([]);
    expect(await count('subscriptions')).toBe(0);
  });

  it.each([['/blog', '/blog/feed'], ['/blog/article', '/rss.xml']])('CA-1 : %s sans flux annoncé → trouvé à l’adresse habituelle %s', async (page, feed) => {
    site.pages.set(page, { type: 'text/html', body: '<html><title>Blog</title></html>' });
    site.pages.set('/feed', { type: 'text/html', body: '<html>Pas un flux</html>' });
    site.pages.set(feed, { body: rss('Le blog', BLOG) });
    const res = await subscribe(ana, site.url(page));
    expect([res.statusCode, res.json().subscription?.feed_url]).toEqual([201, site.url(feed)]);
  });

  it('CA-2 : page web de plus de 2 Mo : son flux annoncé est quand même trouvé', async () => {
    serveBlog();
    site.pages.set('/grosse', { type: 'text/html; charset=utf-8', body: `<link rel="alternate" type="application/rss+xml" href="/feed.xml">${'x'.repeat(2_500_000)}` });
    expect((await subscribe(ana, site.url('/grosse'))).statusCode).toBe(201);
  });

  it('CA-2 : ni flux ni page qui en annonce un → 422 NO_FEED', async () => {
    site.pages.set('/page', { type: 'text/html', body: '<html><head><title>Rien</title></head></html>' });
    site.pages.set('/json', { type: 'application/json', body: '{"a":1}' });
    site.pages.set('/vide.xml', { body: '<?xml version="1.0"?><note>Bonjour</note>' });
    for (const path of ['/page', '/json', '/vide.xml']) {
      const res = await subscribe(ana, site.url(path));
      expect([path, res.statusCode, res.json().error.code]).toEqual([path, 422, 'NO_FEED']);
    }
    expect(await count('subscriptions')).toBe(0);
  });

  it('CA-2 : site en erreur ou absent → 502 FEED_UNAVAILABLE, rien n’est écrit', async () => {
    site.pages.set('/erreur', { status: 500 });
    for (const path of ['/erreur', '/absent']) {
      const res = await subscribe(ana, site.url(path));
      expect([res.statusCode, res.json().error.code]).toEqual([502, 'FEED_UNAVAILABLE']);
    }
    const closed = await subscribe(ana, 'http://127.0.0.1:1/feed.xml');
    expect([closed.statusCode, closed.json().error.code]).toEqual([502, 'FEED_UNAVAILABLE']);
    expect(await count('subscriptions')).toBe(0);
  });

  it('CA-2 : réponse de plus de 2 Mo → 502', async () => {
    site.pages.set('/gros.xml', { body: rss('Gros', [['x'.repeat(100), 'https://blog.exemple.fr/x']]).replace('<channel>', `<channel><!--${'x'.repeat(2_100_000)}-->`) });
    const res = await subscribe(ana, site.url('/gros.xml'));
    expect([res.statusCode, res.json().error.code]).toEqual([502, 'FEED_UNAVAILABLE']);
  });

  it('CA-3 : déjà abonné → 409 SUBSCRIPTION_EXISTS ; un autre utilisateur peut s’abonner', async () => {
    serveBlog();
    expect((await subscribe(ana)).statusCode).toBe(201);
    const again = await subscribe(ana);
    expect([again.statusCode, again.json().error.code]).toEqual([409, 'SUBSCRIPTION_EXISTS']);
    expect((await subscribe(tom)).statusCode).toBe(201);
    expect([await count('subscriptions'), await count('feed_items')]).toEqual([2, 4]);
  });

  it('CA-3 : l’unicité est garantie par PostgreSQL', async () => {
    const insert = () => pool.query(
      "INSERT INTO subscriptions (user_id, feed_url, title, kind) VALUES ($1, 'https://exemple.fr/feed', 'Flux', 'rss')", [ana.id]);
    await insert();
    await expect(insert()).rejects.toMatchObject({ constraint: 'subscriptions_user_feed_key' });
  });

  it('CA-4 : 20 abonnements au plus → 409 TOO_MANY_SUBSCRIPTIONS', async () => {
    for (let i = 0; i < 20; i++) {
      site.pages.set(`/f${i}.xml`, { body: rss(`Flux ${i}`, []) });
      expect((await subscribe(ana, site.url(`/f${i}.xml`))).statusCode).toBe(201);
    }
    site.pages.set('/f20.xml', { body: rss('Flux 20', []) });
    const res = await subscribe(ana, site.url('/f20.xml'));
    expect([res.statusCode, res.json().error.code]).toEqual([409, 'TOO_MANY_SUBSCRIPTIONS']);
    expect(await count('subscriptions')).toBe(20);
  });

  it('CA-5 : domaine interdit → 422 DOMAIN_BLOCKED sans lire le site ; ses éléments sont écartés', async () => {
    const res = await subscribe(ana, 'https://fr.linkedin.com/feed.xml');
    expect([res.statusCode, res.json().error.code]).toEqual([422, 'DOMAIN_BLOCKED']);
    serveBlog([['Bloqué', 'https://www.linkedin.com/posts/1', 'Tue, 15 Dec 2026 10:00:00 GMT'], BLOG[0]!]);
    expect((await subscribe(ana)).statusCode).toBe(201);
    expect((await items()).map((i) => i.url)).toEqual(['https://blog.exemple.fr/2']);
  });

  it('CA-5 : un flux trouvé sur un domaine interdit est refusé', async () => {
    site.pages.set('/', { type: 'text/html', body: '<link rel="alternate" type="application/atom+xml" href="https://www.linkedin.com/feed.xml">' });
    const res = await subscribe(ana, site.url('/'));
    expect([res.statusCode, res.json().error.code]).toEqual([422, 'DOMAIN_BLOCKED']);
    expect(await count('subscriptions')).toBe(0);
  });

  it('CA-6 : une redirection vers une adresse non permise → 422 ADDRESS_NOT_ALLOWED', async () => {
    const port = new URL(site.base).port;
    site.pages.set('/redirige', { status: 302, location: `http://127.0.0.2:${port}/feed.xml` });
    serveBlog();
    const res = await subscribe(ana, site.url('/redirige'));
    expect([res.statusCode, res.json().error.code]).toEqual([422, 'ADDRESS_NOT_ALLOWED']);
    expect(await count('subscriptions')).toBe(0);
  });

  it('CA-6 : les redirections permises sont suivies, 3 au plus', async () => {
    serveBlog();
    site.pages.set('/r1', { status: 301, location: '/feed.xml' });
    const res = await subscribe(ana, site.url('/r1'));
    expect(res.json().subscription.feed_url).toBe(site.url('/feed.xml'));
    for (let i = 0; i < 4; i++) site.pages.set(`/boucle${i}`, { status: 302, location: `/boucle${i + 1}` });
    site.pages.set('/boucle4', { body: rss('Loin', []) });
    const far = await subscribe(ana, site.url('/boucle0'));
    expect([far.statusCode, far.json().error.code]).toEqual([502, 'FEED_UNAVAILABLE']);
  });
});

describe('CA-6 : adresses non publiques, avec la règle par défaut', () => {
  const strict = buildApp({ pool, jwtSecret, llmEncryptionKey });
  afterAll(() => strict.close());

  it('refuse la machine, le réseau local et les adresses réservées, par adresse ou par nom', async () => {
    const user = await createSession(strict, 'strict');
    const port = new URL(site.base).port;
    serveBlog();
    for (const url of [`http://127.0.0.1:${port}/feed.xml`, `http://localhost:${port}/feed.xml`, 'http://10.0.0.1/feed', 'http://192.168.1.1/feed',
      'http://169.254.169.254/latest/meta-data', 'http://[::1]/feed', 'http://[::ffff:127.0.0.1]/feed', 'http://0.0.0.0/feed']) {
      const res = await user.request('POST', '/subscriptions', { url });
      expect([url, res.statusCode, res.json().error.code]).toEqual([url, 422, 'ADDRESS_NOT_ALLOWED']);
    }
    expect(site.requests).toEqual([]);
  });
});

describe('DELETE /subscriptions/:id', () => {
  it('CA-7 : supprime l’abonnement et ses éléments ; celui d’un autre → 404 sans effet', async () => {
    serveBlog();
    const id = (await subscribe(ana)).json().subscription.id;
    expect((await tom.request('DELETE', `/subscriptions/${id}`)).statusCode).toBe(404);
    expect(await count('feed_items')).toBe(2);
    expect((await ana.request('DELETE', `/subscriptions/${id}`)).statusCode).toBe(204);
    expect([await count('subscriptions'), await count('feed_items')]).toEqual([0, 0]);
    expect((await ana.request('DELETE', `/subscriptions/${id}`)).statusCode).toBe(404);
  });

  it('GET /subscriptions : seulement les siens, triés par titre', async () => {
    site.pages.set('/b.xml', { body: rss('Bravo', []) });
    site.pages.set('/a.xml', { body: rss('alpha', []) });
    await subscribe(ana, site.url('/b.xml'));
    await subscribe(ana, site.url('/a.xml'));
    await subscribe(tom, site.url('/a.xml'));
    const res = await ana.request('GET', '/subscriptions');
    expect(res.json().subscriptions.map((s: { title: string }) => s.title)).toEqual(['alpha', 'Bravo']);
  });
});

describe('GET /feed', () => {
  it('CA-8 : éléments de l’utilisateur, les plus récents d’abord, avec la source et saved', async () => {
    serveBlog();
    const id = (await subscribe(ana)).json().subscription.id;
    site.pages.set('/autre.xml', { body: rss('Autre', [['Récent', 'https://autre.exemple.fr/r', 'Wed, 16 Dec 2026 10:00:00 GMT']]) });
    await subscribe(tom, site.url('/autre.xml'));
    await ana.request('POST', '/cards', { url: 'https://blog.exemple.fr/1', title: 'Premier', kind: 'article', content: 'Texte.' });

    const res = await feed(ana);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ due: 0 });
    expect(res.json().items).toEqual([
      { id: expect.any(Number), subscription_id: id, source: 'Le blog', url: 'https://blog.exemple.fr/2', title: 'Deuxième article', kind: 'article', published_at: '2026-12-15T10:00:00.000Z', saved: false },
      { id: expect.any(Number), subscription_id: id, source: 'Le blog', url: 'https://blog.exemple.fr/1', title: 'Premier article', kind: 'article', published_at: '2026-12-14T10:00:00.000Z', saved: true },
    ]);
  });

  it('CA-8 : filtre par source ; celle d’un autre ou invalide → 404 ou 400', async () => {
    serveBlog();
    const blog = (await subscribe(ana)).json().subscription.id;
    site.pages.set('/autre.xml', { body: rss('Autre', [['Récent', 'https://autre.exemple.fr/r', 'Wed, 16 Dec 2026 10:00:00 GMT']]) });
    const other = (await subscribe(ana, site.url('/autre.xml'))).json().subscription.id;
    expect((await feed(ana)).json().items.map((i: { title: string }) => i.title)).toEqual(['Récent', 'Deuxième article', 'Premier article']);
    expect((await feed(ana, `?subscription=${blog}`)).json().items.map((i: { title: string }) => i.title)).toEqual(['Deuxième article', 'Premier article']);
    expect((await feed(tom, `?subscription=${other}`)).statusCode).toBe(404);
    expect((await feed(ana, '?subscription=abc')).statusCode).toBe(400);
  });
});

describe('DELETE /feed/:id', () => {
  it('CA-15 : l’élément disparaît du fil et un rafraîchissement ne le ramène pas', async () => {
    serveBlog();
    await subscribe(ana);
    const [first, second] = (await feed(ana)).json().items;
    expect((await ana.request('DELETE', `/feed/${first.id}`)).statusCode).toBe(204);
    expect((await feed(ana)).json().items.map((i: { id: number }) => i.id)).toEqual([second.id]);
    await refresh(ana, { force: true }); // le flux contient toujours l'élément supprimé
    expect((await feed(ana)).json().items.map((i: { id: number }) => i.id)).toEqual([second.id]);
    expect((await pool.query('SELECT dismissed FROM feed_items WHERE id = $1', [first.id])).rows).toEqual([{ dismissed: true }]);
  });

  it('CA-15 : celui d’un autre ou inconnu → 404 sans effet ; identifiant invalide → 400', async () => {
    serveBlog();
    await subscribe(tom);
    const [item] = (await feed(tom)).json().items;
    expect((await ana.request('DELETE', `/feed/${item.id}`)).statusCode).toBe(404);
    expect((await ana.request('DELETE', '/feed/999999')).statusCode).toBe(404);
    expect((await ana.request('DELETE', '/feed/abc')).statusCode).toBe(400);
    expect((await feed(tom)).json().items).toHaveLength(2);
  });
});

describe('POST /subscriptions/refresh', () => {
  it('CA-9 : relit seulement les abonnements lus il y a plus de 30 minutes, ajoute les nouveaux éléments sans répéter', async () => {
    serveBlog();
    const id = (await subscribe(ana)).json().subscription.id;
    serveBlog([['Troisième', 'https://blog.exemple.fr/3', 'Wed, 16 Dec 2026 10:00:00 GMT'], ...BLOG], 'Le blog renommé');
    site.requests.length = 0;
    expect((await refresh(ana)).json().items).toHaveLength(2); // lu à l'instant : rien n'est relu
    expect(site.requests).toEqual([]);

    await age(id);
    expect((await feed(ana)).json().due).toBe(1);
    const res = await refresh(ana);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ due: 0, failed: [] });
    expect(res.json().items.map((i: { title: string; source: string }) => [i.title, i.source])).toEqual([
      ['Troisième', 'Le blog renommé'], ['Deuxième article', 'Le blog renommé'], ['Premier article', 'Le blog renommé'],
    ]);
    expect(await count('feed_items')).toBe(3);
  });

  it('CA-9 : force relit tout ; corps invalide → 400', async () => {
    serveBlog();
    await subscribe(ana);
    site.requests.length = 0;
    expect((await refresh(ana, { force: true })).statusCode).toBe(200);
    expect(site.requests).toEqual(['/feed.xml']);
    expect((await refresh(ana, { force: 'oui' })).statusCode).toBe(400);
    expect((await refresh(ana, { autre: true })).statusCode).toBe(400);
  });

  it('CA-9 : ne garde que les 30 plus récents par source', async () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) =>
      [`Article ${i}`, `https://blog.exemple.fr/${i}`, new Date(Date.UTC(2026, 10, 1 + i)).toUTCString()] as [string, string, string]);
    serveBlog(many(25));
    await subscribe(ana);
    serveBlog(many(40).slice(15)); // 15 à 39
    await refresh(ana, { force: true });
    const titles = (await items()).map((i) => i.title);
    expect(titles).toHaveLength(30);
    expect(titles[0]).toBe('Article 39');
    expect(titles.at(-1)).toBe('Article 10');
  });

  it('CA-9 : erreur après la première écriture → rien ne reste, la date de lecture est inchangée', async () => {
    serveBlog();
    const id = (await subscribe(ana)).json().subscription.id;
    await age(id);
    const before = (await pool.query('SELECT refreshed_at FROM subscriptions')).rows[0].refreshed_at;
    const item = { url: 'https://blog.exemple.fr/9', title: 'Neuf', kind: 'article' as const, publishedAt: new Date() };
    await expect(saveRefresh(pool, ana.id, [{ id, title: 'Le blog', siteUrl: null, items: [item, { ...item, url: 'https://blog.exemple.fr/10', title: ' ' }] }]))
      .rejects.toMatchObject({ constraint: 'feed_items_title_len' });
    expect(await count('feed_items')).toBe(2);
    expect((await pool.query('SELECT refreshed_at FROM subscriptions')).rows[0].refreshed_at).toEqual(before);
  });

  it('CA-9 : PostgreSQL refuse un élément sur l’abonnement d’un autre', async () => {
    serveBlog();
    const id = (await subscribe(tom)).json().subscription.id;
    await expect(pool.query(
      "INSERT INTO feed_items (user_id, subscription_id, url, title, kind) VALUES ($1, $2, 'https://exemple.fr/x', 'x', 'article')", [ana.id, id]))
      .rejects.toMatchObject({ constraint: 'feed_items_subscription_fk' });
  });

  it('CA-10 : un flux en panne garde ses éléments et sa date, les autres sont relus', async () => {
    serveBlog();
    const blog = (await subscribe(ana)).json().subscription.id;
    site.pages.set('/autre.xml', { body: rss('Autre', []) });
    const other = (await subscribe(ana, site.url('/autre.xml'))).json().subscription.id;
    await age(blog);
    await age(other);
    site.pages.set('/feed.xml', { status: 503 });
    site.pages.set('/autre.xml', { body: rss('Autre', [['Nouveau', 'https://autre.exemple.fr/n', 'Wed, 16 Dec 2026 10:00:00 GMT']]) });
    const res = await refresh(ana);
    expect(res.json()).toMatchObject({ failed: [blog], due: 1 });
    expect(res.json().items.map((i: { title: string }) => i.title)).toEqual(['Nouveau', 'Deuxième article', 'Premier article']);
  });
});
