import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { findFeedLinks, isPublicAddress, parseFeed, linkIsGone } from '../src/feeds.ts';

// Spec : docs/specs/favoris.md, CA-6 et CA-11
const FEED = 'https://blog.exemple.fr/feed.xml';

describe('CA-11 : lecture d’un flux', () => {
  it('RSS : titres nettoyés, liens résolus par rapport au flux, sans fragment, éléments inutilisables ignorés', () => {
    const feed = parseFeed(`<?xml version="1.0"?><rss version="2.0"><channel>
      <title>  Mon   blog </title><link>https://blog.exemple.fr/</link>
      <item><title><![CDATA[<b>Gras</b> et
        retour]]></title><link>/articles/1#haut</link><pubDate>Tue, 15 Dec 2026 10:00:00 GMT</pubDate></item>
      <item><title>Sans lien</title></item>
      <item><title></title><link>https://blog.exemple.fr/vide</link></item>
      <item><title>Script</title><link>javascript:alert(1)</link></item>
      <item><title>Par guid</title><pubDate>Mon, 14 Dec 2026 10:00:00 GMT</pubDate><guid>https://blog.exemple.fr/guid</guid></item>
      <item><title>${'x'.repeat(400)}</title><link>https://blog.exemple.fr/long</link><pubDate>Sun, 13 Dec 2026 10:00:00 GMT</pubDate></item>
    </channel></rss>`, FEED);
    expect(feed).toMatchObject({ title: 'Mon blog', siteUrl: 'https://blog.exemple.fr/' });
    expect(feed!.items.map(({ url, title }) => [url, title.length > 50 ? title.length : title])).toEqual([
      ['https://blog.exemple.fr/articles/1', 'Gras et retour'],
      ['https://blog.exemple.fr/guid', 'Par guid'],
      ['https://blog.exemple.fr/long', 300],
    ]);
    expect(feed!.items[0]!.publishedAt).toEqual(new Date('2026-12-15T10:00:00Z'));
  });

  it('Atom et RDF : titre, lien alternate, date ; YouTube → vidéo', () => {
    const atom = parseFeed(`<feed xmlns="http://www.w3.org/2005/Atom"><title type="html">A &amp;lt;b&amp;gt; B</title>
      <link rel="self" href="https://x.fr/feed"/><link href="https://x.fr/"/>
      <entry><title>Vidéo</title><link rel="enclosure" href="https://x.fr/f.mp3"/><link rel="alternate" href="https://youtu.be/abc"/><updated>2026-12-01T00:00:00Z</updated></entry>
      <entry><title>Texte</title><link href="https://x.fr/t"/><published>2026-12-02T00:00:00Z</published></entry>
    </feed>`, 'https://x.fr/feed');
    expect(atom).toMatchObject({ title: 'A B', siteUrl: 'https://x.fr/' });
    expect(atom!.items.map(({ url, kind }) => [url, kind])).toEqual([['https://x.fr/t', 'article'], ['https://youtu.be/abc', 'video']]);

    const rdf = parseFeed(`<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">
      <channel><title>RDF</title><link>https://r.fr/</link></channel>
      <item><title>Un</title><link>https://r.fr/1</link><dc:date>2026-12-03T00:00:00Z</dc:date></item></rdf:RDF>`, 'https://r.fr/rss');
    expect(rdf!.items).toEqual([{ url: 'https://r.fr/1', title: 'Un', kind: 'article', publishedAt: new Date('2026-12-03T00:00:00Z') }]);
  });

  it('date absente ou dans le futur : la date de lecture', () => {
    const before = Date.now();
    const feed = parseFeed(`<rss><channel><title>T</title>
      <item><title>A</title><link>https://a.fr/a</link></item>
      <item><title>B</title><link>https://a.fr/b</link><pubDate>Fri, 01 Jan 2100 00:00:00 GMT</pubDate></item></channel></rss>`, FEED);
    for (const item of feed!.items) expect(item.publishedAt.getTime()).toBeGreaterThanOrEqual(before);
    for (const item of feed!.items) expect(item.publishedAt.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('entités : externes refusées, internes non développées', () => {
    expect(parseFeed(`<?xml version="1.0"?><!DOCTYPE r [<!ENTITY x SYSTEM "file:///etc/passwd">]><rss><channel><title>&x;</title></channel></rss>`, FEED)).toBeNull();
    const lol = parseFeed(`<?xml version="1.0"?><!DOCTYPE r [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">]>
      <rss><channel><title>T &b;</title><item><title>&b;&b;&b;</title><link>https://a.fr/</link></item></channel></rss>`, FEED);
    expect(lol!.title.length).toBeLessThan(20);
  });

  it('ce qui n’est pas un flux → null', () => {
    for (const text of ['<html><body>Bonjour</body></html>', '{"a":1}', '<note>x</note>', '']) {
      expect(parseFeed(text, FEED)).toBeNull();
    }
  });
});

describe('CA-1 : flux annoncé par une page', () => {
  it('lit les balises link alternate RSS ou Atom, résout les adresses, met les commentaires en dernier', () => {
    const html = `<head><link rel="stylesheet" href="/s.css">
      <link rel="alternate" type="application/rss+xml" title="Flux des commentaires" href="/comments/feed/">
      <LINK REL="Alternate" TYPE="application/atom+xml" HREF='/atom.xml?a=1&amp;b=2'>
      <link rel=alternate type=application/rss+xml href=https://autre.fr/rss>
      <link rel="alternate" type="text/html" href="/en/"></head>`;
    expect(findFeedLinks(html, 'https://blog.exemple.fr/page')).toEqual([
      'https://blog.exemple.fr/atom.xml?a=1&b=2', 'https://autre.fr/rss', 'https://blog.exemple.fr/comments/feed/',
    ]);
  });

  it('chaîne YouTube par son nom (@…) : flux annoncé loin dans la page', () => {
    const html = `<script>${'x'.repeat(700_000)}</script><link rel="alternate" type="application/rss+xml" title="RSS" href="https://www.youtube.com/feeds/videos.xml?channel_id=UCabcdefghijklmnopqrstuv">`;
    expect(findFeedLinks(html, 'https://www.youtube.com/@exemple')).toEqual(['https://www.youtube.com/feeds/videos.xml?channel_id=UCabcdefghijklmnopqrstuv']);
  });

  it('page d’une chaîne YouTube : flux de la chaîne', () => {
    expect(findFeedLinks('', 'https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv/videos'))
      .toEqual(['https://www.youtube.com/feeds/videos.xml?channel_id=UCabcdefghijklmnopqrstuv']);
    expect(findFeedLinks('<script>var x = {"videoDetails":{"videoId":"abc","channelId":"UCabcdefghijklmnopqrstuv"}}</script>', 'https://www.youtube.com/watch?v=abc'))
      .toEqual(['https://www.youtube.com/feeds/videos.xml?channel_id=UCabcdefghijklmnopqrstuv']);
  });
});

describe('CA-6 : adresses publiques', () => {
  it('refuse la machine, le réseau local et les plages réservées', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1',
      '::1', '::', 'fe80::1', 'fc00::1', 'fd12::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:8.8.8.8', '64:ff9b::a00:1']) {
      expect([ip, isPublicAddress(ip)]).toEqual([ip, false]);
    }
    for (const ip of ['8.8.8.8', '151.101.1.1', '2606:4700::1111']) expect([ip, isPublicAddress(ip)]).toEqual([ip, true]);
  });
});

describe('lien disparu (recommandations CA-22)', () => {
  const isAllowed = () => true;
  const serve = async (status: number, location?: string) => {
    const server = createServer((req, res) => {
      res.writeHead(req.url === '/fin' ? 404 : status, location ? { Location: location } : {});
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, close: () => server.close() };
  };

  it.each([[200, undefined, false], [404, undefined, true], [410, undefined, true], [403, undefined, false], [500, undefined, false], [301, '/fin', true], [302, '/', false]])(
    'réponse %i vers %s → %s', async (status, location, gone) => {
      const site = await serve(status, location);
      expect(await linkIsGone(site.url, { isAllowed })).toBe(gone);
      site.close();
    });

  it('n’appelle jamais une adresse privée, même après une redirection', async () => {
    const site = await serve(200);
    expect(await linkIsGone(site.url)).toBe(true);
    expect(await linkIsGone('http://localhost:1/')).toBe(true);
    site.close();
  });
});
