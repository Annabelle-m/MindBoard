// @vitest-environment jsdom
// Aperçu d'une page (spec docs/specs/popup.md CA-13).
import { describe, expect, it } from 'vitest';
import { pageThumbnail } from '../src/lib/ui';

const source = (box: HTMLElement) => box.querySelector('img')?.getAttribute('src') ?? null;

describe('CA-13 : image de la page dans l\'aperçu, sinon icône du type', () => {
  it('image annoncée par la page', () => {
    expect(source(pageThumbnail('article', 'https://exemple.fr/a', 'https://exemple.fr/i.jpg'))).toBe('https://exemple.fr/i.jpg');
  });
  it('vidéo YouTube : sa miniature', () => {
    expect(source(pageThumbnail('video', 'https://www.youtube.com/watch?v=abc123def', undefined))).toBe('https://i.ytimg.com/vi/abc123def/mqdefault.jpg');
  });
  it('sans image, image non sécurisée ou image disparue : l\'icône seule', () => {
    const none = pageThumbnail('article', 'https://exemple.fr/a', undefined);
    const insecure = pageThumbnail('article', 'https://exemple.fr/a', 'http://exemple.fr/i.jpg');
    const broken = pageThumbnail('article', 'https://exemple.fr/a', 'https://exemple.fr/i.jpg');
    broken.querySelector('img')!.dispatchEvent(new Event('error'));
    for (const box of [none, insecure, broken]) expect([source(box), box.querySelector('svg') !== null]).toEqual([null, true]);
  });
});
