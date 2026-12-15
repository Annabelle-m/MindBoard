// Images des articles (spec docs/specs/interface.md, CA-29).
import { beforeEach, expect, it } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { forgetImage, imagesFor, rememberImage, safeImageUrl, youtubeThumbnail } from '../src/lib/card-images';

beforeEach(() => void installFakeChrome({}));

it.each([
  ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3', 'dQw4w9WgXcQ'], ['https://youtu.be/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
  ['https://m.youtube.com/shorts/abcDEF12345', 'abcDEF12345'],
])('CA-29 : miniature YouTube de %s', (url, id) => expect(youtubeThumbnail(url)).toBe(`https://i.ytimg.com/vi/${id}/mqdefault.jpg`));

it.each(['https://exemple.fr/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/', 'https://www.youtube.com/watch?v=../../x'])(
  'CA-29 : pas de miniature pour %s', (url) => expect(youtubeThumbnail(url)).toBeNull());

it('CA-29 : adresse relative complétée, http et javascript refusés', () => {
  expect(safeImageUrl('/a.png', 'https://exemple.fr/b')).toBe('https://exemple.fr/a.png');
  for (const url of ['http://exemple.fr/a.png', 'javascript:alert(1)', 'data:image/png;base64,AA', '']) expect(safeImageUrl(url)).toBeNull();
});

it('CA-29 : image retrouvée malgré le fragment, puis oubliée', async () => {
  await rememberImage('https://exemple.fr/a#intro', 'https://cdn.exemple.fr/a.jpg');
  expect(await imagesFor(['https://exemple.fr/a', 'https://exemple.fr/b'])).toEqual(['https://cdn.exemple.fr/a.jpg', null]);
  await forgetImage('https://exemple.fr/a');
  expect(await imagesFor(['https://exemple.fr/a'])).toEqual([null]);
});
