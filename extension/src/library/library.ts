// Bibliothèque (B-12, spec docs/specs/interface.md) : toutes les cartes en liste, avec recherche, filtres et tri.
// Adresses acceptées : library.html?q=…, ?category=12 et ?status=pending (liens de l'accueil).
import { articleMenu, articleRow, closeMenusOnOutsideClick } from '../lib/article-row';
import { filterArticles, listArticles, type Article, type LibraryFilter } from '../lib/articles';
import type { User } from '../lib/auth';
import { boardErrorMessage, type Category } from '../lib/board';
import { $, say } from '../lib/dom';
import { listCategories } from '../lib/save-card';
import { mountShell } from '../lib/shell';

const search = $<HTMLInputElement>('search');
const categorySelect = $<HTMLSelectElement>('filter-category');
const statusInputs = [...$('filter-status').querySelectorAll('input')];
const sortSelect = $<HTMLSelectElement>('sort');

let user: User | null = null;
let articles: Article[] = [];
let categories: Category[] = [];

function currentFilter(): LibraryFilter {
  const category = categorySelect.value;
  return {
    search: search.value,
    category: category === 'all' || category === 'none' ? category : Number(category),
    status: statusInputs.find((input) => input.checked)!.value as LibraryFilter['status'],
    sort: sortSelect.value as LibraryFilter['sort'],
  };
}

function render(): void {
  const found = filterArticles(articles, categories, currentFilter());
  $('result-count').textContent = `${found.length} article${found.length > 1 ? 's' : ''}`;
  $('empty').hidden = articles.length > 0;
  $('no-result').hidden = articles.length === 0 || found.length > 0;
  $('articles').replaceChildren(...found.map((article) =>
    articleRow(article, categories.find((c) => c.id === article.category_id), 
      articleMenu(article, () => removed(article), (e) => say(boardErrorMessage(e))))));
}

function removed(article: Article): void {
  articles = articles.filter((a) => a !== article);
  say('Article supprimé.', 'ok');
  render();
}

closeMenusOnOutsideClick();
search.addEventListener('input', render);
for (const select of [categorySelect, $('filter-status'), sortSelect]) select.addEventListener('change', render);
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
const wantedStatus = statusInputs.find((input) => input.value === params.get('status'));
if (wantedStatus) wantedStatus.checked = true;

/** Liste ou grille : simple préférence d'affichage, gardée par le navigateur (CA-13). */
function setView(view: string): void {
  localStorage.setItem('library-view', view);
  $('articles').classList.toggle('grid', view === 'grid');
  for (const name of ['list', 'grid']) $(`view-${name}`).setAttribute('aria-pressed', String(name === view));
}
for (const name of ['list', 'grid']) $(`view-${name}`).addEventListener('click', () => setView(name));
setView(localStorage.getItem('library-view') === 'grid' ? 'grid' : 'list');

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
