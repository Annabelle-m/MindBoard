// Bibliothèque (B-12, spec docs/specs/interface.md) : toutes les cartes, par catégorie ou en liste, avec recherche, filtres et tri.
// Adresses acceptées : library.html?q=…, ?category=12 et ?status=pending (liens de l'accueil).
import { articleMenu, articleRow, closeMenusOnOutsideClick } from '../lib/article-row';
import { filterArticles, groupByCategory, listArticles, type Article, type CategoryGroup, type LibraryFilter } from '../lib/articles';
import type { User } from '../lib/auth';
import { boardErrorMessage, GRAY, updateCategory, type Category } from '../lib/board';
import { $, el, say } from '../lib/dom';
import { categoryIcon, icon, type IconName } from '../lib/icons';
import { listCategories } from '../lib/save-card';
import { mountShell } from '../lib/shell';

const VIEW_KEY = 'library-layout';
const search = $<HTMLInputElement>('search');
const categorySelect = $<HTMLSelectElement>('filter-category');
const statusInputs = [...$('filter-status').querySelectorAll('input')];
const sortSelect = $<HTMLSelectElement>('sort');

let user: User | null = null;
let articles: Article[] = [];
let categories: Category[] = [];
let view: 'grid' | 'list' = localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid';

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
  const filter = currentFilter();
  const found = filterArticles(articles, categories, filter);
  $('result-count').textContent = `${found.length} article${found.length > 1 ? 's' : ''}`;
  $('empty').hidden = articles.length > 0;
  $('no-result').hidden = articles.length === 0 || found.length > 0;
  $('articles').classList.toggle('grid', view === 'grid');
  if (view === 'list') {
    $('articles').replaceChildren(el('ul', 'article-list boxed', ...found.map(row)));
    return;
  }
  const unfiltered = filter.search.trim() === '' && filter.category === 'all' && filter.status === 'all';
  $('articles').replaceChildren(...groupByCategory(found, categories, unfiltered).map(panel));
}

const row = (article: Article): HTMLLIElement =>
  articleRow(article, categories.find((c) => c.id === article.category_id),
    articleMenu(article, () => removed(article), (e) => say(boardErrorMessage(e))));

/** Encart d'une catégorie : nom, nombre, crayon, puis tous ses articles (CA-21). */
function panel({ category, articles: own }: CategoryGroup): HTMLElement {
  const name = category?.name ?? 'Sans catégorie';
  const header = el('header', '', el('span', 'category-icon', icon(category ? categoryIcon(name) : 'folder')),
    el('div', '', el('h2', '', name), el('p', 'muted', `${own.length} article${own.length > 1 ? 's' : ''}`)));
  const box = el('section', 'library-panel', header,
    own.length ? el('ul', 'article-list', ...own.map(row)) : el('p', 'muted panel-empty', 'Aucun article dans cette catégorie.'));
  box.style.setProperty('--category', category?.color ?? GRAY);
  box.setAttribute('aria-label', name);
  if (category) {
    box.dataset.category = String(category.id);
    header.append(iconButton('pencil', `Renommer la catégorie « ${name} »`, 'rename', () => editName(header, category)));
  }
  return box;
}

function iconButton(name: IconName, label: string, className: string, onClick?: () => void): HTMLButtonElement {
  const button = el('button', `icon-button ${className}`, icon(name));
  button.type = onClick ? 'button' : 'submit';
  button.title = label;
  button.setAttribute('aria-label', label);
  if (onClick) button.addEventListener('click', onClick);
  return button;
}

/** Remplace l'en-tête de l'encart par un champ. Entrée enregistre, Échap annule (CA-22). */
function editName(header: HTMLElement, category: Category): void {
  const input = el('input');
  input.value = category.name;
  input.required = true;
  input.maxLength = 50;
  input.setAttribute('aria-label', 'Nom de la catégorie');
  const save = iconButton('check', 'Enregistrer', 'save-name');
  const cancel = () => {
    say();
    form.replaceWith(header);
    header.querySelector<HTMLButtonElement>('.rename')?.focus();
  };
  const form = el('form', 'rename-form', input, save, iconButton('close', 'Annuler', 'cancel', cancel));
  form.addEventListener('keydown', (event) => { if (event.key === 'Escape') cancel(); });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (save.disabled) return;
    if (input.value.trim() === category.name) return cancel();
    save.disabled = true;
    try {
      await updateCategory(category.id, { name: input.value });
      categories = await listCategories(); // l'ordre alphabétique peut changer
      fillCategories(categorySelect.value);
      say('Catégorie renommée.', 'ok');
      render();
    } catch (e) {
      say(boardErrorMessage(e)); // le champ reste ouvert pour corriger
      save.disabled = false;
    }
  });
  header.replaceWith(form);
  input.select();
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

/** Par catégorie ou en liste : simple préférence d'affichage, gardée par le navigateur (CA-13). */
const showView = () => {
  for (const name of ['list', 'grid']) $(`view-${name}`).setAttribute('aria-pressed', String(name === view));
};
for (const name of ['list', 'grid'] as const) {
  $(`view-${name}`).addEventListener('click', () => {
    view = name;
    localStorage.setItem(VIEW_KEY, name);
    showView();
    render();
  });
}
showView();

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
