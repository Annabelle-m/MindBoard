// Accueil (B-12, spec docs/specs/interface.md) : fil d'attente et catégories favorites.
import { articleMenu, articleRow, closeMenusOnOutsideClick, GENERATION_ICONS } from '../lib/article-row';
import { filterArticles, listArticles, pendingArticles, pickFavorites, type Article } from '../lib/articles';
import type { User } from '../lib/auth';
import { boardErrorMessage, setCardCategory, type Category } from '../lib/board';
import { categoryPanel } from '../lib/category-panel';
import { categoryPicker } from '../lib/category-picker';
import { askLevel } from '../lib/level';
import { $, el, link, say } from '../lib/dom';
import { generationLink, type GenerationKind } from '../lib/generate';
import { generateFromCards, generationKindLabel, generationsErrorMessage } from '../lib/generations';
import { icon } from '../lib/icons';
import { listCategories } from '../lib/save-card';
import { mountShell } from '../lib/shell';
import { getFavoriteIds, setFavoriteIds } from '../lib/storage';
import { showRecommendations } from './recommendations';

const QUEUE_SIZE = 3;
const dialog = $<HTMLDialogElement>('favorites-dialog');

let user: User | null = null;
let articles: Article[] = [];
let categories: Category[] = [];
let favoriteIds: number[] = [];
/** Cartes dont la génération est en cours. */
const generating = new Set<number>();
/** Catégorie choisie dans le fil, pas encore enregistrée : identifiant de carte → identifiant de catégorie. */
const chosen = new Map<number, number>();

const categoryOf = (article: Article) => categories.find((c) => c.id === article.category_id);

function renderQueue(): void {
  const pending = pendingArticles(articles);
  $('queue-count').textContent = String(pending.length);
  $('queue-empty').hidden = pending.length > 0;
  $('queue-all').hidden = pending.length <= QUEUE_SIZE;
  $('queue').replaceChildren(...pending.slice(0, QUEUE_SIZE).map((article) =>
    articleRow(article, categoryOf(article), ...generateActions(article), menu(article))));
}

const menu = (article: Article) => articleMenu(article, {
  categories,
  onMoved: (name) => moved(name),
  onDeleted: () => removed(article),
  onError: (e) => say(boardErrorMessage(e)),
});

function moved(name: string): void {
  say(`Article déplacé vers « ${name} ».`, 'ok');
  renderQueue();
  renderFavorites();
}

function removed(article: Article): void {
  articles = articles.filter((a) => a !== article);
  say('Article supprimé.', 'ok');
  renderQueue();
  renderFavorites();
}

function generateActions(article: Article): HTMLElement[] {
  const busy = generating.has(article.id);
  const buttons = (['course', 'summary'] satisfies GenerationKind[]).map((kind) => {
    const button = el('button', `soft ${kind}`, icon(GENERATION_ICONS[kind]), generationKindLabel(kind));
    button.type = 'button';
    button.dataset.kind = kind;
    const unsorted = article.category_id === null && !chosen.has(article.id);
    button.disabled = busy || unsorted;
    if (unsorted) button.title = 'Choisissez d\'abord une catégorie';
    button.setAttribute('aria-label', `${generationKindLabel(kind)} de « ${article.title} »`);
    button.addEventListener('click', () => void generate(article, kind));
    return button;
  });
  if (article.category_id === null && !busy) return [picker(article), ...buttons];
  return busy ? [el('span', 'generating', el('span', 'spinner'), 'Traitement en cours…'), ...buttons] : buttons;
}

/** Article sans catégorie : il faut en choisir une avant de générer. Elle n'est enregistrée qu'au clic sur « Cours » ou « Résumé » (CA-31). */
function picker(article: Article): HTMLElement {
  return categoryPicker({
    label: `Catégorie de « ${article.title} », nécessaire pour générer`,
    categories,
    chosen: chosen.get(article.id),
    onChoose: (category) => {
      chosen.set(article.id, category.id);
      renderQueue();
      $('queue').querySelector<HTMLElement>(`[data-id="${article.id}"] .category-picker > summary`)?.focus(); // la ligne vient d'être recréée
    },
    onCreated: async (category) => {
      chosen.set(article.id, category.id);
      await onRenamed();
    },
  });
}

/** Succès : la carte quitte le fil. Échec : elle y reste, prête à un nouvel essai (CA-4). */
async function generate(article: Article, kind: GenerationKind): Promise<void> {
  const category = article.category_id ?? chosen.get(article.id);
  if (generating.has(article.id) || category === undefined) return;
  const level = await askLevel(kind);
  if (level === null) return; // fenêtre fermée sans choisir
  generating.add(article.id);
  say();
  renderQueue();
  try {
    if (article.category_id === null) article.category_id = (await setCardCategory(article.id, category)).category_id;
    chosen.delete(article.id);
    const id = await generateFromCards(kind, [article.id], level);
    article.generations[kind] = id;
    say(`${generationKindLabel(kind)} prêt. `, 'ok', link(generationLink(id), '', 'Ouvrir'));
  } catch (e) {
    say(generationsErrorMessage(e));
  } finally {
    generating.delete(article.id);
    renderQueue();
    renderFavorites(); // l'état « En attente » y est aussi affiché
  }
}

function renderFavorites(): void {
  $('favorites-empty').hidden = categories.length > 0;
  $('choose-favorites').hidden = categories.length < 2;
  $('favorites').replaceChildren(...pickFavorites(categories, favoriteIds).map(favoritePanel));
}

/** Même encart que dans la bibliothèque, avec tous les articles de la catégorie (CA-6). */
function favoritePanel(category: Category): HTMLElement {
  const own = filterArticles(articles, categories, { search: '', category: category.id, status: 'all', sort: 'recent' });
  return categoryPanel({ category, articles: own }, { heading: 'h3', row, onRenamed });
}

const row = (article: Article): HTMLLIElement => articleRow(article, categoryOf(article), menu(article));

async function onRenamed(): Promise<void> {
  categories = await listCategories();
  renderQueue();
  renderFavorites();
}

/** Une liste par rang : l'ordre se choisit au clavier comme à la souris, sans glisser-déposer. */
function openFavorites(): void {
  $('favorites-error').hidden = true;
  $('favorites-fields').replaceChildren(...pickFavorites(categories, favoriteIds).map((favorite, index) => {
    const select = el('select', '', ...categories.map((c) => new Option(c.name, String(c.id))));
    select.id = `favorite-${index + 1}`;
    select.value = String(favorite.id);
    const label = el('label', '', `Catégorie ${index + 1}`);
    label.htmlFor = select.id;
    return el('div', '', label, select);
  }));
  dialog.showModal();
}

/** Une recommandation vient d'être enregistrée : elle entre dans le fil d'attente ou dans sa catégorie. */
async function reloadArticles(): Promise<void> {
  const current = user;
  const loaded = await listArticles();
  if (user !== current) return;
  articles = loaded;
  renderQueue();
  renderFavorites();
}

closeMenusOnOutsideClick();
$('choose-favorites').addEventListener('click', openFavorites);
$('favorites-cancel').addEventListener('click', () => dialog.close());
$('favorites-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!user) return;
  const ids = [...$('favorites-fields').querySelectorAll('select')].map((select) => Number(select.value));
  const duplicate = new Set(ids).size !== ids.length;
  $('favorites-error').hidden = !duplicate;
  if (duplicate) return;
  await setFavoriteIds(user.id, ids);
  favoriteIds = ids;
  dialog.close();
  renderFavorites();
});

await mountShell(async (current) => {
  user = current;
  $('logged-out').hidden = current !== null;
  $('content').hidden = true;
  dialog.close();
  say();
  if (!current) return;
  $('loading').hidden = false;
  try {
    const loaded = await Promise.all([listArticles(), listCategories(), getFavoriteIds(current.id)]);
    if (user !== current) return; // le compte a changé pendant le chargement
    [articles, categories, favoriteIds] = loaded;
    $('greeting').textContent = `Bonjour ${current.first_name} 👋`;
    renderQueue();
    renderFavorites();
    $('content').hidden = false;
    void showRecommendations(reloadArticles); // sans attendre : la recherche peut durer, l'accueil est déjà utilisable
  } catch (e) {
    say(boardErrorMessage(e));
  } finally {
    if (user === current) $('loading').hidden = true;
  }
});
