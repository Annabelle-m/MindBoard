// Bibliothèque (B-12, spec docs/specs/interface.md) : toutes les cartes, par catégorie ou en liste, avec recherche, filtres et tri.
// Adresses acceptées : library.html?q=…, ?category=12 et ?status=pending (liens de l'accueil), ?card=42 (lien du popup).
import { articleMenu, articleRow, closeMenusOnOutsideClick } from '../lib/article-row';
import { filterArticles, groupByCategory, listArticles, type Article, type CategoryGroup, type LibraryFilter } from '../lib/articles';
import type { User } from '../lib/auth';
import { boardErrorMessage, createCategory, type Category } from '../lib/board';
import { nextColor } from '../lib/category-colors';
import { shownIcon } from '../lib/category-icons';
import { categoryPanel } from '../lib/category-panel';
import { $, el, say } from '../lib/dom';
import { icon, type IconName } from '../lib/icons';
import { listCategories } from '../lib/save-card';
import { mountShell } from '../lib/shell';

const VIEW_KEY = 'library-layout';
const PAGE_SIZE = 5;
/** Page affichée de chaque encart, à partir de 0 (CA-21). */
const pages = new Map<number | null, number>();
const search = $<HTMLInputElement>('search');
const statusInputs = [...$('filter-status').querySelectorAll('input')];
const sortSelect = $<HTMLSelectElement>('sort');

let user: User | null = null;
let articles: Article[] = [];
let categories: Category[] = [];
let chosen: LibraryFilter['category'] = 'all';
let view: 'grid' | 'list' = localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid';

function currentFilter(): LibraryFilter {
  return {
    search: search.value,
    category: chosen,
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
  $('articles').classList.toggle('focus', chosen !== 'all'); // une seule catégorie : ses articles en grandes cartes
  renderChips();
  if (view === 'list') {
    $('articles').replaceChildren(el('ul', 'article-list boxed', ...found.map(row)));
    return;
  }
  const unfiltered = filter.search.trim() === '' && filter.status === 'all';
  const shown = typeof chosen === 'number' ? categories.filter((c) => c.id === chosen) : chosen === 'none' ? [] : categories;
  $('articles').replaceChildren(...groupByCategory(found, shown, unfiltered).map(panel));
}

/** Une pastille par catégorie, avec son nombre d'articles : un clic n'affiche qu'elle (CA-7). */
function renderChips(): void {
  const count = (id: number | null) => articles.filter((article) => article.category_id === id).length;
  const chip = (value: LibraryFilter['category'], name: string, total: number, image: IconName | null, color?: string) => {
    const button = el('button', 'category-chip', ...(image ? [icon(image)] : []), el('span', 'name', name), el('span', 'count', String(total)));
    button.type = 'button';
    button.dataset.category = String(value);
    button.setAttribute('aria-pressed', String(value === chosen));
    if (color) button.style.setProperty('--category', color);
    button.addEventListener('click', () => choose(value));
    return button;
  };
  const loose = count(null);
  $('filter-category').replaceChildren(
    chip('all', 'Toutes', articles.length, 'tiles'),
    ...categories.map((c) => chip(c.id, c.name, count(c.id), shownIcon(c), c.color)),
    ...(loose || chosen === 'none' ? [chip('none', 'Sans catégorie', loose, 'folder')] : []));
}

function choose(category: LibraryFilter['category']): void {
  chosen = category;
  render();
  $('filter-category').querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus(); // les pastilles viennent d'être recréées
}

const row = (article: Article): HTMLLIElement =>
  articleRow(article, categories.find((c) => c.id === article.category_id),
    articleMenu(article, {
      categories,
      onRenamed: () => {
        say('Article renommé.', 'ok');
        render();
      },
      onMoved: (name) => {
        say(`Article déplacé vers « ${name} ».`, 'ok');
        render();
      },
      onDeleted: () => removed(article),
      onError: (e) => say(boardErrorMessage(e)),
    }));

const panel = (group: CategoryGroup): HTMLElement => categoryPanel(group, {
  heading: 'h2', row, onRenamed: refreshCategories,
  paging: chosen === 'all' ? { size: PAGE_SIZE, pages } : undefined, // une seule catégorie : toutes ses grandes cartes
});

/** Après une création ou un renommage. */
async function refreshCategories(): Promise<void> {
  categories = await listCategories(); // l'ordre alphabétique peut changer
  render();
}

/** Lien du popup (popup CA-10) : montre l'article et le met un instant en évidence. */
function showArticle(cardId: string): void {
  const article = articles.find((a) => String(a.id) === cardId);
  if (article && view === 'grid' && chosen === 'all') { // va à la page de son encart
    const siblings = filterArticles(articles, categories, currentFilter()).filter((a) => a.category_id === article.category_id);
    const index = siblings.indexOf(article);
    if (index >= 0) pages.set(article.category_id, Math.floor(index / PAGE_SIZE));
    render();
  }
  const line = [...$('articles').querySelectorAll<HTMLElement>('.article-row')].find((r) => r.dataset.id === cardId);
  if (!line) return say("Cet article n'est plus dans votre bibliothèque.");
  line.classList.add('found');
  line.scrollIntoView({ block: 'center' });
}

function removed(article: Article): void {
  articles = articles.filter((a) => a !== article);
  say('Article supprimé.', 'ok');
  render();
}

// --- Nouvelle catégorie : un nom suffit, l'icône suit le nom et la couleur est la prochaine libre (CA-28) ---
const newForm = $<HTMLFormElement>('new-category-form');
const newName = $<HTMLInputElement>('new-category-name');
function showNewForm(visible: boolean): void {
  newForm.reset();
  newForm.hidden = !visible;
  $('new-category').hidden = visible;
  (visible ? newName : $('new-category')).focus();
}
$('new-category').addEventListener('click', () => showNewForm(true));
$('new-category-cancel').addEventListener('click', () => showNewForm(false));
newForm.addEventListener('keydown', (event) => { if (event.key === 'Escape') showNewForm(false); });
newForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const submit = newForm.querySelector('button')!;
  if (submit.disabled) return;
  submit.disabled = true;
  try {
    const created = await createCategory({ name: newName.value, color: nextColor(categories) });
    chosen = 'all';
    await refreshCategories();
    showNewForm(false);
    say(`Catégorie « ${created.name} » créée.`, 'ok');
    const box = $('articles').querySelector(`[data-category="${created.id}"]`);
    box?.classList.add('new');
    box?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  } catch (e) {
    say(boardErrorMessage(e)); // le champ reste ouvert pour corriger
  } finally {
    submit.disabled = false;
  }
});

closeMenusOnOutsideClick();
search.addEventListener('input', render);
$('reset-filters').addEventListener('click', () => {
  search.value = '';
  statusInputs[0]!.checked = true;
  choose('all');
});
for (const select of [$('filter-status'), sortSelect]) select.addEventListener('change', render);
for (const form of ['search-form', 'filter-form']) $(form).addEventListener('submit', (event) => event.preventDefault());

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
    // Catégorie de l'adresse ; inconnue ou absente : toutes
    const wanted = params.get('category');
    chosen = wanted === 'none' ? 'none' : categories.find((c) => String(c.id) === wanted)?.id ?? 'all';
    render();
    $('content').hidden = false;
    const card = params.get('card');
    if (card) showArticle(card);
  } catch (e) {
    say(boardErrorMessage(e));
  } finally {
    if (user === current) $('loading').hidden = true;
  }
});
