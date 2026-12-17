// Accueil (B-12, spec docs/specs/interface.md) : fil d'attente, recommandations et cours récemment consultés.
import { articleMenu, articleRow, closeMenusOnOutsideClick } from '../lib/article-row';
import { listArticles, pendingArticles, type Article } from '../lib/articles';
import type { User } from '../lib/auth';
import { boardErrorMessage, setCardCategory, type Category } from '../lib/board';
import { generateButton } from '../lib/ui';
import { categoryPicker } from '../lib/category-picker';
import { askOptions } from '../lib/level';
import { $, el, link, say } from '../lib/dom';
import { generationLink, type GenerationKind } from '../lib/generate';
import { generateFromCards, generationKindLabel, generationsErrorMessage } from '../lib/generations';
import { icon } from '../lib/icons';
import { listCategories } from '../lib/save-card';
import { mountShell } from '../lib/shell';
import { showRecentCourses } from './courses';
import { refreshCategoryPickers, showRecommendations } from './recommendations';

const QUEUE_SIZE = 3;
/** Page affichée du fil d'attente, à partir de 0 (CA-3). */
let queuePage = 0;
/** Article désigné par l'adresse (home.html?card=…), à montrer une fois les cartes chargées. */
let wanted = Number(new URLSearchParams(location.search).get('card')) || null;

let user: User | null = null;
let articles: Article[] = [];
let categories: Category[] = [];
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
  const pages = Math.ceil(pending.length / QUEUE_SIZE);
  const found = pending.findIndex((article) => article.id === wanted);
  if (found >= 0) queuePage = Math.floor(found / QUEUE_SIZE);
  queuePage = Math.min(queuePage, Math.max(pages - 1, 0)); // la dernière page peut se vider
  $('queue-pages').hidden = pages < 2;
  $('queue-page').textContent = `${queuePage + 1} / ${pages}`;
  $<HTMLButtonElement>('queue-prev').disabled = queuePage === 0;
  $<HTMLButtonElement>('queue-next').disabled = queuePage >= pages - 1;
  $('queue').replaceChildren(...pending.slice(queuePage * QUEUE_SIZE, (queuePage + 1) * QUEUE_SIZE).map((article) =>
    articleRow(article, categoryOf(article), ...generateActions(article), menu(article))));
  if (found >= 0) {
    const line = $('queue').querySelector<HTMLElement>(`[data-id="${wanted}"]`)!;
    line.classList.add('found');
    line.scrollIntoView({ block: 'center' });
    wanted = null; // une fois : les pages se changent ensuite librement
  }
}

for (const [id, step] of [['queue-prev', -1], ['queue-next', 1]] as const) {
  $(id).addEventListener('click', () => {
    queuePage += step;
    renderQueue();
  });
}

const menu = (article: Article) => articleMenu(article, {
  categories,
  onRenamed: () => {
    say('Article renommé.', 'ok');
    renderQueue();
  },
  onMoved: (name) => moved(name),
  onDeleted: () => removed(article),
  onError: (e) => say(boardErrorMessage(e)),
});

function moved(name: string): void {
  say(`Article déplacé vers « ${name} ».`, 'ok');
  renderQueue();
}

function removed(article: Article): void {
  articles = articles.filter((a) => a !== article);
  say('Article supprimé.', 'ok');
  renderQueue();
}

function generateActions(article: Article): HTMLElement[] {
  const busy = generating.has(article.id);
  const buttons = (['course', 'summary'] satisfies GenerationKind[]).map((kind) => {
    const unsorted = article.category_id === null && !chosen.has(article.id);
    const button = generateButton(kind, {
      subject: article.title,
      disabled: busy,
      blocked: unsorted ? 'Choisissez d\'abord une catégorie' : undefined,
      onClick: () => void generate(article, kind),
    });
    button.setAttribute('aria-label', `${generationKindLabel(kind)} de « ${article.title} »`);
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
      await reloadCategories();
    },
  });
}

/** Succès : la carte quitte le fil. Échec : elle y reste, prête à un nouvel essai (CA-4). */
async function generate(article: Article, kind: GenerationKind): Promise<void> {
  const category = article.category_id ?? chosen.get(article.id);
  if (generating.has(article.id) || category === undefined) return;
  const options = await askOptions(kind);
  if (options === null) return; // fenêtre fermée sans choisir
  generating.add(article.id);
  say();
  renderQueue();
  try {
    if (article.category_id === null) article.category_id = (await setCardCategory(article.id, category)).category_id;
    chosen.delete(article.id);
    const id = await generateFromCards(kind, [article.id], options);
    article.generations[kind] = id;
    say(`${generationKindLabel(kind)} prêt. `, 'ok', link(generationLink(id), '', 'Ouvrir'));
  } catch (e) {
    say(generationsErrorMessage(e));
  } finally {
    generating.delete(article.id);
    renderQueue();
  }
}

/** Après la création d'une catégorie depuis le fil ou une proposition. */
async function reloadCategories(): Promise<void> {
  categories = await listCategories();
  renderQueue();
  refreshCategoryPickers();
}

/** Une recommandation vient d'être enregistrée : elle entre dans le fil d'attente. */
async function reloadArticles(): Promise<void> {
  const current = user;
  const loaded = await listArticles();
  if (user !== current) return;
  articles = loaded;
  renderQueue();
}

closeMenusOnOutsideClick();

await mountShell(async (current) => {
  user = current;
  $('logged-out').hidden = current !== null;
  $('content').hidden = true;
  say();
  if (!current) return;
  $('loading').hidden = false;
  try {
    const loaded = await Promise.all([listArticles(), listCategories(), showRecentCourses().catch((e) => say(boardErrorMessage(e)))]);
    if (user !== current) return; // le compte a changé pendant le chargement
    [articles, categories] = loaded;
    $('greeting').replaceChildren('Bonjour ', el('span', 'greeting-name', current.first_name));
    renderQueue();
    $('content').hidden = false;
    void showRecommendations({ categories: () => categories, onSaved: reloadArticles, onCategoryCreated: reloadCategories }); // sans attendre : la recherche peut durer, l'accueil est déjà utilisable
  } catch (e) {
    say(boardErrorMessage(e));
  } finally {
    if (user === current) $('loading').hidden = true;
  }
});
