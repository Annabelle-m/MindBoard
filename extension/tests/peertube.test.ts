// Vidéos PeerTube (spec docs/specs/extraction.md, CA-11) : description et sous-titres lus par l'API publique du site.
import { expect, it, vi } from 'vitest';
import { peertubeId, readPeertube, subtitleText } from '../src/lib/peertube';

const ORIGIN = 'https://tube.exemple.fr';
const VTT = 'WEBVTT\nKind: captions\n\n1\n00:00:00.000 --> 00:00:02.000 align:start\nBonjour à <c.jaune>tous</c>.\n\nNOTE interne\n\n2\n00:02.000 --> 00:04.000\nBonjour à tous.\n\n3\n00:04.000 --> 00:06.000\nOn parle\nd&amp;index.\n';
const serve = (answers: Record<string, unknown>) => vi.fn(async (url: string) => {
  const body = answers[url.replace(ORIGIN, '')];
  return body === undefined ? new Response('', { status: 404 }) : new Response(typeof body === 'string' ? body : JSON.stringify(body));
}) as unknown as typeof fetch;

it('CA-11 : reconnaît l’adresse d’une vidéo PeerTube, pas une autre page', () => {
  expect(['/videos/watch/23b051d5-92c9-41f3-b70a-9e4ea75a3b32', '/w/kkGMgK9ZtnKfYAgnEtQxbv', '/w/p/liste', '/watch?v=abcdefghijk', '/videos/recently-added']
    .map((path) => peertubeId(ORIGIN + path))).toEqual(['23b051d5-92c9-41f3-b70a-9e4ea75a3b32', 'kkGMgK9ZtnKfYAgnEtQxbv', null, null, null]);
});

it('CA-11 : sous-titres sans minutage, balise ni répétition', () => {
  expect(subtitleText(VTT)).toBe('Bonjour à tous. On parle d&index.');
});

it('CA-11 : titre, description et sous-titres français de préférence', async () => {
  const fetchMock = serve({
    '/api/v1/videos/abcdefgh': { name: 'Les index', description: 'À quoi servent-ils ?', previewPath: '/img/a.jpg' },
    '/api/v1/videos/abcdefgh/captions': { data: [{ language: { id: 'en' }, captionPath: '/en.vtt' }, { language: { id: 'fr' }, captionPath: '/fr.vtt' }] },
    '/fr.vtt': VTT,
  });
  expect(await readPeertube(ORIGIN, 'abcdefgh', fetchMock)).toEqual({
    title: 'Les index', image: `${ORIGIN}/img/a.jpg`, transcript: true,
    content: 'Les index\n\nÀ quoi servent-ils ?\n\nTranscription de la vidéo :\nBonjour à tous. On parle d&index.',
  });
});

it('CA-11 : sans sous-titres, ou sous-titres sur un autre site → titre et description', async () => {
  const video = { name: 'Les index', description: null };
  for (const captions of [undefined, { data: [] }, { data: [{ language: { id: 'fr' }, captionPath: 'https://ailleurs.fr/fr.vtt' }] }]) {
    const fetchMock = serve({ '/api/v1/videos/abcdefgh': video, ...(captions && { '/api/v1/videos/abcdefgh/captions': captions }) });
    expect(await readPeertube(ORIGIN, 'abcdefgh', fetchMock)).toEqual({ title: 'Les index', content: 'Les index', transcript: false });
    expect(vi.mocked(fetchMock).mock.calls.every(([url]) => String(url).startsWith(ORIGIN))).toBe(true);
  }
});

it('CA-11 : site qui n’est pas PeerTube → null, la page est lue normalement', async () => {
  expect(await readPeertube(ORIGIN, 'abcdefgh', serve({}))).toBeNull();
  expect(await readPeertube(ORIGIN, 'abcdefgh', serve({ '/api/v1/videos/abcdefgh': '<html>' }))).toBeNull();
});
