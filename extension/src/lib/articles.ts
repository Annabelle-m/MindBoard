// Cartes vues comme des articles à lire (B-12) : fil d'attente, favoris, recherche. Sans DOM.
// Spec : docs/specs/interface.md.
import { api } from './api';
import { listCards, type Card, type Category } from './board';
import { imagesFor } from './card-images';
import type { GenerationKind } from './generate';
import { listGenerations, type GenerationSummary } from './generations';

export interface Article extends Card {
  /** Identifiant de la génération la plus récente de chaque type. Vide : la carte est en attente. */
  generations: Partial<Record<GenerationKind, number>>;
  image?: string | null;
}

/** GET /cards ne dit pas quelles cartes ont un résumé ou un cours : on le demande carte par carte. */
export async function listArticles(): Promise<Article[]> {
  const [cards, { generations }] = await Promise.all([
    listCards(), api<{ generations: GenerationSummary[] }>('/generations'),
  ]);
  const images = await imagesFor(cards.map((card) => card.url));
  if (generations.length === 0) return cards.map((card, i) => ({ ...card, generations: {}, image: images[i] }));
  return Promise.all(cards.map(async (card, i) => ({ ...card, image: images[i], generations: latestByKind(await listGenerations(card.id)) })));
}

/** L'API renvoie les plus récentes d'abord : la première de chaque type est la bonne. */
function latestByKind(generations: GenerationSummary[]): Article['generations'] {
  const latest: Article['generations'] = {};
  for (const { kind, id } of generations) latest[kind] ??= id;
  return latest;
}

const isPending = (article: Article) => Object.keys(article.generations).length === 0;
const newestFirst = (a: Article, b: Article) => b.created_at.localeCompare(a.created_at) || b.id - a.id;

/** Fil d'attente : cartes sans résumé ni cours (CA-3). */
export const pendingArticles = (articles: Article[]) => articles.filter(isPending).sort(newestFirst);

export const MAX_FAVORITES = 3;

/** Catégories choisies, dans l'ordre du choix, complétées par les premières de la liste (CA-5). */
export function pickFavorites(categories: Category[], chosenIds: number[]): Category[] {
  const chosen = chosenIds.map((id) => categories.find((c) => c.id === id)).filter((c) => c !== undefined);
  return [...new Set([...chosen, ...categories])].slice(0, MAX_FAVORITES);
}

export interface CategoryGroup {
  /** null : « Sans catégorie ». */
  category: Category | null;
  articles: Article[];
}

/** Un groupe par catégorie, dans l'ordre reçu, puis les articles sans catégorie s'il y en a (CA-21). */
export function groupByCategory(articles: Article[], categories: Category[], showEmpty: boolean): CategoryGroup[] {
  const groups: CategoryGroup[] = categories.map((category) =>
    ({ category, articles: articles.filter((article) => article.category_id === category.id) }));
  const known = new Set<number | null>(categories.map((category) => category.id));
  const others = articles.filter((article) => !known.has(article.category_id));
  return [...groups.filter((group) => showEmpty || group.articles.length > 0), ...(others.length ? [{ category: null, articles: others }] : [])];
}

export interface LibraryFilter {
  search: string;
  category: 'all' | 'none' | number;
  status: 'all' | 'pending' | GenerationKind;
  sort: 'recent' | 'oldest' | 'title';
}

/** « Été » et « ete » deviennent identiques : minuscules, sans accents. */
const simplify = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Articles à afficher, triés. Chaque mot cherché doit être dans le titre, le domaine ou la catégorie (CA-7). */
export function filterArticles(articles: Article[], categories: Category[], filter: LibraryFilter): Article[] {
  const words = simplify(filter.search).split(/\s+/).filter(Boolean);
  const found = articles.filter((article) => {
    if (filter.category !== 'all' && article.category_id !== (filter.category === 'none' ? null : filter.category)) return false;
    if (filter.status === 'pending' && !isPending(article)) return false;
    if ((filter.status === 'summary' || filter.status === 'course') && !article.generations[filter.status]) return false;
    const category = categories.find((c) => c.id === article.category_id)?.name ?? '';
    const text = simplify(`${article.title} ${article.domain} ${category}`);
    return words.every((word) => text.includes(word));
  });
  if (filter.sort === 'title') return found.sort((a, b) => a.title.localeCompare(b.title, 'fr'));
  found.sort(newestFirst);
  return filter.sort === 'oldest' ? found.reverse() : found;
}
