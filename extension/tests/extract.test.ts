// Tests de l'extraction du contenu (B-03, spec docs/specs/extraction.md).
// Les pages de tests/fixtures/ sont des versions simplifiées et reconstituées de chaque type de page.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { checkSupportedUrl, detectKind, extract, MAX_CONTENT, UnsupportedPageError } from '../src/lib/extract';

const page = (fixture: string, url: string) => {
  const html = readFileSync(join(import.meta.dirname, 'fixtures', fixture), 'utf8');
  return extract(new JSDOM(html, { url }).window.document, url);
};
const doc = (html: string, url: string) => new JSDOM(html, { url }).window.document;

describe('Types de pages', () => {
  it('CA-1 : article → kind article, titre, premier paragraphe, sans le menu ni le pied de page', () => {
    const r = page('article.html', 'https://blog.exemple.fr/2026/index-postgresql');
    expect(r).toMatchObject({ url: 'https://blog.exemple.fr/2026/index-postgresql', kind: 'article', title: 'Comprendre les index PostgreSQL' });
    expect(r.content).toContain("Un index B-tree accélère les recherches d'égalité et d'intervalle");
    expect(r.content).toContain('Les index composites suivent l\'ordre de leurs colonnes');
    expect(r.content).not.toContain('Accueil du blog');
    expect(r.content).not.toContain('Mentions légales');
  });

  it('CA-1 : les paragraphes restent séparés', () => {
    const r = page('article.html', 'https://blog.exemple.fr/2026/index-postgresql');
    expect(r.content).toMatch(/au prix d'un coût supplémentaire à chaque écriture\.\n+PostgreSQL choisit/);
  });

  it('CA-2 : page de documentation → kind documentation', () => {
    const r = page('documentation.html', 'https://docs.exemple.org/current/sql-createindex.html');
    expect(r.kind).toBe('documentation');
    expect(r.title).toBe('CREATE INDEX — Reference manual');
    expect(r.content).toContain('CREATE INDEX constructs an index on the specified column(s)');
    expect(r.content).not.toContain('UPDATE');
  });

  it('CA-3 : vidéo YouTube → kind video, titre et description complète, sans les commentaires', () => {
    const r = page('youtube.html', 'https://www.youtube.com/watch?v=abc123');
    expect(r.kind).toBe('video');
    expect(r.title).toBe('Les transactions SQL en 10 minutes');
    expect(r.content).toContain('Les transactions SQL en 10 minutes');
    expect(r.content).toContain('BEGIN, COMMIT et ROLLBACK avec des exemples concrets.');
    expect(r.content).toContain('07:40 Niveaux d\'isolation');
    expect(r.content).not.toContain('...plus');
    expect(r.content).not.toContain('Super vidéo');
  });

  it('CA-3 : YouTube sans éléments rendus → titre et description des balises meta', () => {
    const r = extract(
      doc('<html><head><title>Vidéo - YouTube</title><meta name="title" content="Vidéo courte"><meta name="description" content="Résumé de la vidéo."></head><body></body></html>', 'https://youtu.be/xyz'),
      'https://youtu.be/xyz',
    );
    expect(r).toMatchObject({ kind: 'video', title: 'Vidéo courte' });
    expect(r.content).toContain('Résumé de la vidéo.');
  });

  it('CA-4 : post X → kind post, « Post de @compte », texte du post affiché et pas celui des autres', () => {
    const r = page('x-post.html', 'https://x.com/ana_dev/status/1868000000000000001');
    expect(r.kind).toBe('post');
    expect(r.title).toBe('Post de @ana_dev');
    expect(r.content).toBe("Astuce PostgreSQL : un index partiel sur les lignes actives divise par 10 la taille de l'index. #postgres");
  });

  it('CA-4 : twitter.com est traité comme x.com', () => {
    expect(detectKind('https://twitter.com/ana_dev/status/1')).toBe('post');
  });

  it('post Instagram → kind post, « Post de @compte », légende', () => {
    const r = page('instagram.html', 'https://www.instagram.com/p/ABC123/');
    expect(r).toMatchObject({ kind: 'post', title: 'Post de @data.club' });
    expect(r.content).toBe('Le schéma en étoile expliqué en une image. Une table de faits au centre, des dimensions autour.');
  });

  it.each([
    ['https://developer.mozilla.org/fr/docs/Web/API/fetch', 'documentation'],
    ['https://docs.python.org/3/library/json.html', 'documentation'],
    ['https://www.postgresql.org/docs/17/indexes.html', 'documentation'],
    ['https://exemple.fr/api/reference', 'documentation'],
    ['https://man7.org/linux/man-pages/man1/ls.1.html', 'documentation'],
    ['https://www.manager.fr/germany-api-news', 'article'],
    ['https://blog.exemple.fr/apiculture', 'article'],
    ['https://www.youtube.com/watch?v=1', 'video'],
    ['https://m.youtube.com/watch?v=1', 'video'],
    ['https://www.youtube.com/@chaine', 'video'], // CA-3 : chaîne (décision du 16 décembre)
    ['https://www.youtube.com/channel/UC123', 'video'],
    ['https://www.youtube.com/@chaine/videos', 'video'],
    ['https://www.youtube.com/playlist?list=PL1', 'video'],
    ['https://www.youtube.com/live/abc123def', 'video'],
    ['https://www.youtube.com/', 'article'],
    ['https://x.com/ana_dev', 'article'],
    ['https://www.instagram.com/reel/XYZ/', 'post'],
  ])('détection du type : %s → %s', (url, kind) => {
    expect(detectKind(url)).toBe(kind);
  });
});

describe('Contenu', () => {
  it('CA-5 : contenu de plus de 100 000 caractères → tronqué à exactement 100 000', () => {
    const long = 'Lorem ipsum dolor sit amet. '.repeat(5000); // 140 000 caractères
    const r = extract(doc(`<html><head><title>Long</title></head><body><article><p>${long}</p></article></body></html>`, 'https://exemple.fr/long'), 'https://exemple.fr/long');
    expect(MAX_CONTENT).toBe(100_000);
    expect(r.content.length).toBe(100_000);
  });

  it('CA-5 : la troncature ne coupe pas un emoji en deux', () => {
    const text = 'a' + '😀'.repeat(60_000); // 120 001 unités UTF-16
    const r = extract(doc(`<html><body><p>${text}</p></body></html>`, 'https://exemple.fr/emoji'), 'https://exemple.fr/emoji');
    expect(r.content.length).toBeLessThanOrEqual(100_000);
    expect(r.content.endsWith('😀')).toBe(true);
  });

  it('CA-6 : aucune balise HTML ni texte de <script> ou <style>', () => {
    for (const [fixture, url] of [
      ['article.html', 'https://blog.exemple.fr/a'],
      ['documentation.html', 'https://docs.exemple.org/a'],
      ['youtube.html', 'https://www.youtube.com/watch?v=a'],
    ]) {
      const { content } = page(fixture, url);
      expect(content).not.toMatch(/<\/?[a-z][^>]*>/i);
      expect(content).not.toContain('analytics');
      expect(content).not.toContain('font-family');
      expect(content).not.toContain('publicité injectée');
    }
  });

  it('CA-6 : espaces normalisés (pas d\'espaces multiples ni de lignes vides en série)', () => {
    const { content } = page('article.html', 'https://blog.exemple.fr/a');
    expect(content).not.toMatch(/[ \t]{2,}/);
    expect(content).not.toMatch(/\n{3,}/);
    expect(content).toBe(content.trim());
  });

  it('page sans Readability exploitable → texte de <body>, titre <title>', () => {
    const r = extract(doc('<html><head><title>  Note   courte </title></head><body><div>Juste une ligne.</div></body></html>', 'https://exemple.fr/n'), 'https://exemple.fr/n');
    expect(r).toEqual({ url: 'https://exemple.fr/n', title: 'Note courte', kind: 'article', content: 'Juste une ligne.' });
  });

  it('page sans titre → le domaine sert de titre ; titre limité à 300 caractères', () => {
    expect(extract(doc('<html><body><p>Texte.</p></body></html>', 'https://www.exemple.fr/x'), 'https://www.exemple.fr/x').title).toBe('www.exemple.fr');
    const t = 'T'.repeat(400);
    expect(extract(doc(`<html><head><title>${t}</title></head><body><p>Texte.</p></body></html>`, 'https://exemple.fr/'), 'https://exemple.fr/').title).toHaveLength(300);
  });

  it("l'extraction ne modifie pas la page", () => {
    const d = doc(readFileSync(join(import.meta.dirname, 'fixtures', 'article.html'), 'utf8'), 'https://blog.exemple.fr/a');
    const before = d.documentElement.outerHTML;
    extract(d, 'https://blog.exemple.fr/a');
    expect(d.documentElement.outerHTML).toBe(before);
  });
});

describe('Pages non prises en charge', () => {
  it.each([
    'chrome://extensions/',
    'about:blank',
    'about:addons',
    'moz-extension://abc/popup.html',
    'chrome-extension://abc/popup.html',
    'file:///C:/Users/tom/notes.html',
    'edge://settings',
    'view-source:https://exemple.fr/',
    'https://chromewebstore.google.com/detail/abc',
    'https://chrome.google.com/webstore/detail/abc',
    'https://addons.mozilla.org/fr/firefox/addon/abc/',
    'https://exemple.fr/rapport.pdf',
    'https://exemple.fr/rapport.PDF?download=1',
    'pas une url',
  ])('CA-7 : %s → page non prise en charge', (url) => {
    expect(() => checkSupportedUrl(url)).toThrow(UnsupportedPageError);
  });

  it('CA-7 : message « Page non prise en charge »', () => {
    expect(() => checkSupportedUrl('about:blank')).toThrow('Page non prise en charge');
  });

  it.each(['https://exemple.fr/article', 'http://localhost:8080/page', 'https://addons.mozilla.org.exemple.fr/'])('%s est acceptée', (url) => {
    expect(() => checkSupportedUrl(url)).not.toThrow();
  });

  it('CA-7 : PDF ouvert dans le lecteur du navigateur → non pris en charge', () => {
    // jsdom ne sait pas ouvrir un PDF : on simule le document du lecteur intégré.
    const d = doc('<html><body><embed type="application/pdf"></body></html>', 'https://exemple.fr/doc');
    Object.defineProperty(d, 'contentType', { value: 'application/pdf' });
    expect(() => extract(d, 'https://exemple.fr/doc')).toThrow(UnsupportedPageError);
  });

  it('page sans texte → non prise en charge', () => {
    expect(() => extract(doc('<html><body><img src="a.png"></body></html>', 'https://exemple.fr/img'), 'https://exemple.fr/img')).toThrow(UnsupportedPageError);
  });
});
