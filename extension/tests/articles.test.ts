// @vitest-environment jsdom
// Tests de l'accueil et de la bibliothèque (B-12). Spec : docs/specs/interface.md.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { articleRow, relativeDay } from '../src/lib/article-row';
import {
  filterArticles, groupByCategory, listArticles, pendingArticles, pickFavorites, recentArticles, type Article, type LibraryFilter,
} from '../src/lib/articles';
import type { Category } from '../src/lib/board';
import { categoryIcon } from '../src/lib/icons';
import { getFavoriteIds, setFavoriteIds } from '../src/lib/storage';

const article = (id: number, change: Partial<Article> = {}): Article => ({
  id, url: `https://exemple.fr/${id}`, domain: 'exemple.fr', title: `Titre ${id}`, kind: 'article', category_id: null,
  pos_x: 0, pos_y: 0, created_at: `2026-12-${String(id).padStart(2, '0')}T09:00:00.000Z`, generations: {}, ...change,
});
const category = (id: number, name: string): Category =>
  ({ id, name, color: '#3366cc', card_count: 0, created_at: '2026-12-01T09:00:00.000Z' });
const ids = (items: { id: number }[]) => items.map((item) => item.id);

beforeEach(() => void installFakeChrome({ token: 'jeton' }));

describe('listArticles : cartes et leurs dernières générations', () => {
  const serve = (routes: Record<string, unknown>) => {
    const fetchMock = vi.fn(async (url: string) =>
      new Response(JSON.stringify(routes[url.replace('http://localhost:3000', '')]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  };

  it('CA-8 : garde la génération la plus récente de chaque type', async () => {
    serve({
      '/cards': { cards: [article(1), article(2)] },
      '/generations': { generations: [{ id: 9 }] },
      '/generations?card_id=1': { generations: [{ id: 9, kind: 'summary' }, { id: 5, kind: 'course' }, { id: 4, kind: 'summary' }] },
      '/generations?card_id=2': { generations: [] },
    });
    expect((await listArticles()).map((a) => [a.id, a.generations])).toEqual([[1, { summary: 9, course: 5 }], [2, {}]]);
  });

  it('sans aucune génération, n’interroge pas l’API carte par carte', async () => {
    const fetchMock = serve({ '/cards': { cards: [article(1), article(2)] }, '/generations': { generations: [] } });
    expect((await listArticles()).map((a) => a.generations)).toEqual([{}, {}]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

it('CA-3 : fil d’attente = cartes sans résumé ni cours, récentes d’abord', () => {
  const articles = [article(1), article(4, { generations: { course: 1 } }), article(3), article(2, { generations: { summary: 2 } }), article(5)];
  expect(ids(pendingArticles(articles))).toEqual([5, 3, 1]);
});

it('CA-6 : articles les plus récents d’une catégorie', () => {
  const articles = [1, 2, 3, 4, 5].map((id) => article(id, { category_id: id === 4 ? 8 : 7 }));
  expect(ids(recentArticles(articles, 7))).toEqual([5, 3]);
});

describe('CA-5 : catégories favorites', () => {
  const categories = [category(1, 'A'), category(2, 'B'), category(3, 'C'), category(4, 'D')];

  it.each([
    ['sans choix : les trois premières', [], [1, 2, 3]],
    ['ordre choisi', [4, 1, 3], [4, 1, 3]],
    ['favorite supprimée : complétée', [4, 99, 2], [4, 2, 1]],
    ['doublon ignoré', [4, 4, 2], [4, 2, 1]],
  ])('%s', (_label, chosen, expected) => {
    expect(ids(pickFavorites(categories, chosen))).toEqual(expected);
  });

  it('moins de trois catégories', () => expect(ids(pickFavorites(categories.slice(0, 2), [2]))).toEqual([2, 1]));

  it('le choix est propre à chaque compte', async () => {
    await setFavoriteIds(1, [4, 2, 1]);
    await setFavoriteIds(2, [3]);
    expect(await getFavoriteIds(1)).toEqual([4, 2, 1]);
    expect(await getFavoriteIds(2)).toEqual([3]);
    expect(await getFavoriteIds(3)).toEqual([]);
  });
});

describe('CA-7 : recherche, filtres et tri', () => {
  const categories = [category(7, 'Bases de données'), category(8, 'Web')];
  const articles = [
    article(1, { title: 'Épingler une requête', category_id: 7, generations: { summary: 1 } }),
    article(2, { title: 'zoom sur CSS', domain: 'mdn.dev', category_id: 8, generations: { summary: 2, course: 3 } }),
    article(3, { title: 'Les index', category_id: 7 }),
    article(4, { title: 'Article libre' }),
  ];
  const all: LibraryFilter = { search: '', category: 'all', status: 'all', sort: 'recent' };
  const find = (change: Partial<LibraryFilter>) => ids(filterArticles(articles, categories, { ...all, ...change }));

  it.each<[string, Partial<LibraryFilter>, number[]]>([
    ['tout, récentes d’abord', {}, [4, 3, 2, 1]],
    ['anciennes d’abord', { sort: 'oldest' }, [1, 2, 3, 4]],
    ['par titre, sans tenir compte des accents ni de la casse', { sort: 'title' }, [4, 1, 3, 2]],
    ['titre sans accent', { search: ' epingler ' }, [1]],
    ['domaine', { search: 'MDN' }, [2]],
    ['nom de la catégorie', { search: 'donnees' }, [3, 1]],
    ['tous les mots, dans des champs différents', { search: 'index bases' }, [3]],
    ['aucun résultat', { search: 'absent' }, []],
    ['catégorie', { category: 7 }, [3, 1]],
    ['non rangées', { category: 'none' }, [4]],
    ['en attente', { status: 'pending' }, [4, 3]],
    ['avec un résumé', { status: 'summary' }, [2, 1]],
    ['avec un cours', { status: 'course' }, [2]],
    ['filtres combinés', { category: 7, status: 'summary', search: 'requete' }, [1]],
  ])('%s', (_label, change, expected) => expect(find(change)).toEqual(expected));

  it('ne modifie pas la liste reçue', () => {
    find({ sort: 'title' });
    expect(ids(articles)).toEqual([1, 2, 3, 4]);
  });
});

describe('CA-21 : articles groupés par catégorie', () => {
  const categories = [category(7, 'Bases'), category(8, 'Vide'), category(9, 'Web')];
  const articles = [article(5, { category_id: 9 }), article(4), article(3, { category_id: 7 }), article(2, { category_id: 9 })];
  const summary = (showEmpty: boolean, list = articles) =>
    groupByCategory(list, categories, showEmpty).map((group) => [group.category?.name ?? null, ids(group.articles)]);

  it('ordre des catégories et des articles gardé, « Sans catégorie » à la fin', () => {
    expect(summary(true)).toEqual([['Bases', [3]], ['Vide', []], ['Web', [5, 2]], [null, [4]]]);
  });
  it('avec un filtre, seulement les encarts qui ont un résultat', () => {
    expect(summary(false)).toEqual([['Bases', [3]], ['Web', [5, 2]], [null, [4]]]);
  });
  it('pas d’encart « Sans catégorie » vide', () => {
    expect(summary(true, [article(3, { category_id: 7 })])).toEqual([['Bases', [3]], ['Vide', []], ['Web', []]]);
  });
  it('un article d’une catégorie inconnue n’est pas perdu', () => {
    expect(summary(false, [article(1, { category_id: 99 })])).toEqual([[null, [1]]]);
  });
});

describe('articleRow', () => {
  it('CA-8 : titre, domaine, type, catégorie et liens vers les générations', () => {
    const row = articleRow(article(1, { generations: { summary: 12, course: 15 } }), category(7, 'Web'));
    expect(row.querySelector('.article-title')?.textContent).toBe('Titre 1');
    expect(row.querySelector('.article-meta')?.textContent).toBe(`exemple.fr • ${relativeDay(article(1).created_at)}`);
    expect([...row.querySelectorAll('.tag')].map((tag) => tag.textContent)).toEqual(['Web', 'Article']);
    expect([...row.querySelectorAll('a.badge')].map((a) => [a.textContent, a.getAttribute('href')]))
      .toEqual([['Résumé', 'generation.html?id=12'], ['Cours', 'generation.html?id=15']]);
  });

  it('CA-8 : sans génération → « En attente »', () => {
    const badges = [...articleRow(article(1)).querySelectorAll('.badge')];
    expect(badges.map((badge) => badge.textContent)).toEqual(['En attente']);
  });

  it('CA-11 : HTML du titre affiché en texte, URL javascript: sans lien', () => {
    const row = articleRow(article(1, { title: '<img src=x onerror=alert(1)>', url: 'javascript:alert(1)' }));
    expect(row.querySelector('img')).toBeNull();
    expect(row.querySelector('.article-title')?.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(row.querySelector('a')).toBeNull();
  });
});

it.each([
  ['2026-12-15T00:05:00', 'Aujourd’hui'], ['2026-12-14T23:55:00', 'Hier'], ['2026-12-12T12:00:00', 'Il y a 3 jours'],
  ['2026-12-08T12:00:00', 'La semaine dernière'], ['2026-11-30T12:00:00', 'Il y a 2 semaines'], ['2026-09-10T12:00:00', 'Il y a 3 mois'],
  ['2024-11-01T12:00:00', 'Il y a 2 ans'], ['2026-12-16T08:00:00', 'Aujourd’hui'],
])('CA-8 : date relative de %s → %s', (date, expected) => {
  expect(relativeDay(date, new Date('2026-12-15T10:00:00')).replace("'", '’')).toBe(expected);
});

it.each([['Développement web', 'code'], ['IA & Data', 'chip'], ['Cybersécurité', 'shield'], ['Cuisine', 'folder'], ['Pianistes', 'folder']])(
  'icône de la catégorie « %s » : %s', (name, icon) => expect(categoryIcon(name)).toBe(icon));
