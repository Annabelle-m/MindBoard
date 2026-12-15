// Bibliothèque (B-12, spec docs/specs/interface.md) : toutes les cartes en liste, avec recherche, filtres et tri.
// Adresses acceptées : library.html?q=…, ?category=12 et ?status=pending (liens de l'accueil).
import { articleRow } from '../lib/article-row';
import { filterArticles, listArticles, type Article, type LibraryFilter } from '../lib/articles';
import type { User } from '../lib/auth';
import { boardErrorMessage, deleteCard, type Category } from '../lib/board';
import { $, el, link, say } from '../lib/dom';
import { cardLink, listCategories } from '../lib/save-card';
import { mountShell } from '../lib/shell';

const search = $<HTMLInputElement>('search');
const categorySelect = $<HTMLSelectElement>('filter-category');
const statusSelect = $<HTMLSelectElement>('filter-status');
const sortSelect = $<HTMLSelectElement>('sort');

let user: User | null = null;
let articles: Article[] = [];
let categories: Category[] = [];

function currentFilter(): LibraryFilter {
  const category = categorySelect.value;
  return {
    search: search.value,
    category: category === 'all' || category === 'none' ? category : Number(category),
    status: statusSelect.value as LibraryFilter['status'],
    sort: sortSelect.value as LibraryFilter['sort'],
  };
}

function render(): void {
  const found = filterArticles(articles, categories, currentFilter());
  $('result-count').textContent = `${found.length} article${found.length > 1 ? 's' : ''}`;
  $('empty').hidden = articles.length > 0;
  $('no-result').hidden = articles.length === 0 || found.length > 0;
  $('articles').replaceChildren(...found.map((article) =>
    articleRow(article, categories.find((c) => c.id === article.category_id), menu(article))));
}

/** <details> s'ouvre au clavier et au toucher sans code supplémentaire. */
function menu(article: Article): HTMLElement {
  const summary = el('summary', '', '⋮');
  summary.setAttribute('aria-label', `Actions pour « ${article.title} »`);
  const remove = el('button', 'danger delete', 'Supprimer');
  remove.type = 'button';
  remove.addEventListener('click', () => void removeArticle(article));
  return el('details', 'menu', summary,
    el('div', 'menu-items', link(cardLink(article.id), '', 'Voir sur le whiteboard'), remove));
}

async function removeArticle(article: Article): Promise<void> {
  if (!confirm(`Supprimer « ${article.title} » ? Les résumés et cours qui le citent sont conservés.`)) return;
  try {
    await deleteCard(article.id);
    articles = articles.filter((a) => a !== article);
    say('Article supprimé.', 'ok');
  } catch (e) {
    say(boardErrorMessage(e));
  }
  render();
}

// Un seul menu ouvert à la fois ; un clic ailleurs ou Échap le referme.
const closeMenus = (except?: Element | null) => {
  for (const open of document.querySelectorAll<HTMLDetailsElement>('.menu[open]')) if (open !== except) open.open = false;
};
document.addEventListener('click', (event) => closeMenus((event.target as Element).closest('.menu')));
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeMenus(); });

search.addEventListener('input', render);
for (const select of [categorySelect, statusSelect, sortSelect]) select.addEventListener('change', render);
$('search-form').addEventListener('submit', (event) => event.preventDefault());

/** Garde « Toutes » et « Non rangées », puis ajoute les catégories du compte. Une valeur inconnue revient à « Toutes ». */
function fillCategories(wanted: string): void {
  categorySelect.length = 2;
  for (const category of categories) categorySelect.add(new Option(category.name, String(category.id)));
  categorySelect.value = wanted;
  if (categorySelect.selectedIndex < 0) categorySelect.value = 'all';
}

const params = new URLSearchParams(location.search);
search.value = params.get('q') ?? '';
statusSelect.value = params.get('status') ?? 'all';
if (statusSelect.selectedIndex < 0) statusSelect.value = 'all';

await mountShell(async (current) => {
  user = current;
  $('logged-out').hidden = current !== null;
  $('content').hidden = true;
  say();
  if (!current) return;
  $('loading').hidden = false;
  try {
    const loaded = await Promise.all([listArticles(), listCategories()]);
    if (user !== current) return; // le compte a changé pendant le chargement
    [articles, categories] = loaded;
    fillCategories(params.get('category') ?? 'all');
    render();
    $('content').hidden = false;
  } catch (e) {
    say(boardErrorMessage(e));
  } finally {
    if (user === current) $('loading').hidden = true;
  }
});
