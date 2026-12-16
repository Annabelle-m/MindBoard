// Mes Favoris (A-10). Spec : docs/specs/favoris.md, CA-12 à CA-14.
import { JSDOM } from 'jsdom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { ApiError } from '../src/lib/api';
import {
  dismissFeedItem, findFeed, loadFeed, listSubscriptions, refreshFeed, subscribe, subscriptionErrorMessage, unsubscribe,
} from '../src/lib/feeds';

const doc = (html: string, url: string) => new JSDOM(html, { url }).window.document;
const CHANNEL = 'UCabcdefghijklmnopqrstuv';
const YT_FEED = `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL}`;

describe('CA-12 : flux annoncé par la page', () => {
  it('premier flux RSS ou Atom annoncé, adresse résolue ; les commentaires en dernier recours', () => {
    const page = doc(`<head>
      <link rel="alternate" type="application/rss+xml" title="Commentaires" href="/comments/feed/">
      <link rel="alternate" type="application/atom+xml" title="Articles" href="/feed.atom">
    </head>`, 'https://blog.exemple.fr/2026/article');
    expect(findFeed(page, page.URL)).toEqual({ url: 'https://blog.exemple.fr/feed.atom', youtube: false });
    const comments = doc('<link rel="alternate" type="application/rss+xml" title="Commentaires" href="/comments/feed/">', 'https://blog.exemple.fr/');
    expect(findFeed(comments, comments.URL)).toEqual({ url: 'https://blog.exemple.fr/comments/feed/', youtube: false });
  });

  it('aucun flux, ou adresse qui n’est pas en http(s) → null', () => {
    expect(findFeed(doc('<link rel="stylesheet" href="/s.css">', 'https://a.fr/'), 'https://a.fr/')).toBeNull();
    expect(findFeed(doc('<link rel="alternate" type="application/rss+xml" href="javascript:alert(1)">', 'https://a.fr/'), 'https://a.fr/')).toBeNull();
  });

  it('YouTube : chaîne par l’adresse, par les données de la vidéo affichée, sinon l’API lira la page', () => {
    expect(findFeed(doc('', `https://www.youtube.com/channel/${CHANNEL}/videos`), `https://www.youtube.com/channel/${CHANNEL}/videos`))
      .toEqual({ url: YT_FEED, youtube: true });
    const watch = 'https://www.youtube.com/watch?v=abcdefghijk';
    const data = (videoId: string) => `<script>var ytInitialPlayerResponse = {"videoDetails":{"videoId":"${videoId}","title":"T","channelId":"${CHANNEL}"}};</script>`;
    expect(findFeed(doc(data('abcdefghijk'), watch), watch)).toEqual({ url: YT_FEED, youtube: true });
    // Vidéo précédente (YouTube change de vidéo sans recharger la page) : ces données ne valent plus
    expect(findFeed(doc(data('zzzzzzzzzzz'), watch), watch)).toEqual({ url: null, youtube: true });
    expect(findFeed(doc(`<meta itemprop="channelId" content="${CHANNEL}">`, watch), watch)).toEqual({ url: YT_FEED, youtube: true });
    // Sur une vidéo, le flux du <head> peut être celui d'une chaîne visitée avant : il est ignoré
    expect(findFeed(doc('<link rel="alternate" type="application/rss+xml" href="https://www.youtube.com/feeds/videos.xml?channel_id=UCzzzzzzzzzzzzzzzzzzzzzz">', watch), watch))
      .toEqual({ url: null, youtube: true });
  });
});

describe('CA-12 à CA-14 : appels à l’API', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const reply = (status: number, body: unknown) => fetchMock.mockImplementation(async () => new Response(status === 204 ? null : JSON.stringify(body), { status }));
  const call = () => {
    const [url, init] = fetchMock.mock.calls.at(-1)!;
    return [init.method, url.replace('https://mindboard-api-a8lr.onrender.com', ''), init.body && JSON.parse(init.body)];
  };
  beforeEach(() => {
    installFakeChrome({ token: 'jeton' });
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  it('s’abonner, lister, se désabonner, lire et rafraîchir le fil', async () => {
    const subscription = { id: 3, title: 'Blog' };
    reply(201, { subscription });
    expect(await subscribe('https://blog.exemple.fr/feed')).toEqual(subscription);
    expect(call()).toEqual(['POST', '/subscriptions', { url: 'https://blog.exemple.fr/feed' }]);
    reply(200, { subscriptions: [subscription] });
    expect(await listSubscriptions()).toEqual([subscription]);
    reply(204, null);
    await unsubscribe(3);
    expect(call()).toEqual(['DELETE', '/subscriptions/3', undefined]);
    await dismissFeedItem(8);
    expect(call()).toEqual(['DELETE', '/feed/8', undefined]);
    reply(200, { items: [], due: 0 });
    await loadFeed();
    expect(call()).toEqual(['GET', '/feed', undefined]);
    await loadFeed(3);
    expect(call()).toEqual(['GET', '/feed?subscription=3', undefined]);
    reply(200, { items: [], due: 0, failed: [] });
    await refreshFeed(false);
    expect(call()).toEqual(['POST', '/subscriptions/refresh', {}]);
    await refreshFeed(true);
    expect(call()).toEqual(['POST', '/subscriptions/refresh', { force: true }]);
  });

  it('messages clairs pour chaque refus', () => {
    const message = (status: number, code: string) => subscriptionErrorMessage(new ApiError(status, code, 'x'));
    expect(message(409, 'SUBSCRIPTION_EXISTS')).toBe('Vous êtes déjà abonné à cette source.');
    expect(message(409, 'TOO_MANY_SUBSCRIPTIONS')).toBe('20 sources au plus : désabonnez-vous d\'une autre d\'abord.');
    expect(message(422, 'NO_FEED')).toBe('Aucun flux RSS ou Atom à cette adresse.');
    expect(message(422, 'ADDRESS_NOT_ALLOWED')).toBe('Cette adresse ne désigne pas un site public.');
    expect(message(422, 'DOMAIN_BLOCKED')).toBe('Ce site n\'autorise pas la réutilisation de son contenu.');
    expect(message(502, 'FEED_UNAVAILABLE')).toBe('Le site n\'a pas répondu, réessayez plus tard.');
    expect(message(400, 'VALIDATION_ERROR')).toBe('Adresse invalide. Exemple : https://exemple.fr/feed');
  });
});
