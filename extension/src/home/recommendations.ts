// Encart « Recommandé pour vous » de l'accueil (A-09, spec docs/specs/recommandations.md, CA-14 à CA-16).
import { addErrorMessage, readAndSave, requestAccess } from '../lib/add-article';
import { GENERATION_ICONS, KIND_ICONS, thumbnail } from '../lib/article-row';
import { kindLabel, safeHref, setCardCategory, type Category } from '../lib/board';
import { youtubeThumbnail } from '../lib/card-images';
import { categoryPicker } from '../lib/category-picker';
import { $, el, link, say } from '../lib/dom';
import { generationLink, type GenerationKind } from '../lib/generate';
import { generateFromCards, generationKindLabel, generationsErrorMessage } from '../lib/generations';
import { icon } from '../lib/icons';
import { askOptions } from '../lib/level';
import { answerRecommendation, loadRecommendations, recommendationErrorMessage, refreshRecommendations, type Recommendation, type Recommendations } from '../lib/recommendations';

const SHOWN = 3;

/** Vrai pendant l'attente : recommandation en cours de lecture ou de génération → texte affiché. */
const busy = new Map<number, string>();
let items: Recommendation[] = [];
/** Change à chaque session : une réponse tardive d'un ancien compte est ignorée. */
let session = 0;
/** Catégorie choisie, pas encore enregistrée : identifiant de recommandation → identifiant de catégorie. */
const chosen = new Map<number, number>();

interface HomeActions {
  categories: () => Category[];
  /** Après l'enregistrement d'un article : l'accueil relit ses cartes. */
  onSaved: () => Promise<void>;
  /** Après la création d'une catégorie depuis une proposition. */
  onCategoryCreated: () => Promise<void>;
}
let home: HomeActions;

export async function showRecommendations(actions: HomeActions): Promise<void> {
  home = actions;
  chosen.clear();
  const current = ++session;
  busy.clear();
  try {
    const loaded = await loadRecommendations();
    if (current !== session) return;
    show(loaded);
    if (loaded.due > 0) await refresh();
  } catch (e) {
    if (current === session) fail(e);
  }
}

async function refresh(): Promise<void> {
  const current = session;
  $('reco-error').hidden = true;
  $('reco-empty').hidden = true;
  $('reco-loading').hidden = false;
  try {
    const loaded = await refreshRecommendations();
    if (current === session) show(loaded);
  } catch (e) {
    if (current === session) fail(e);
  } finally {
    if (current === session) $('reco-loading').hidden = true;
  }
}

function fail(error: unknown): void {
  $('reco-error-text').textContent = recommendationErrorMessage(error);
  $('reco-error').hidden = false;
}
$('reco-retry').addEventListener('click', () => void refresh());

function show({ recommendations, preferences }: Recommendations): void {
  items = recommendations.slice(0, SHOWN); // une proposition traitée n'est pas remplacée (CA-16)
  $('reco-setup').hidden = preferences > 0;
  $('reco-edit').hidden = preferences === 0;
  render();
}

/** Une catégorie vient d'être créée sur l'accueil : elle apparaît aussi dans les listes des propositions. */
export function refreshCategoryPickers(): void {
  if (items.length > 0) render();
}

function render(): void {
  $('reco-list').replaceChildren(...items.map(card));
  $('reco-empty').hidden = items.length > 0 || !$('reco-setup').hidden;
}

/** Titre, site et raison viennent du web et de l'IA : texte seulement, et lien http(s) vérifié. */
function card(item: Recommendation): HTMLElement {
  const href = safeHref(item.url);
  const title = href ? link(href, 'reco-title', item.title) : el('span', 'reco-title', item.title);
  if (title instanceof HTMLAnchorElement) {
    title.target = '_blank';
    title.rel = 'noopener noreferrer';
  }
  const waiting = busy.get(item.id);
  const action = (className: string, name: string, label: string, run: () => void, needsCategory: boolean, ...content: (Node | string)[]) => {
    const button = el('button', className, ...content);
    button.type = 'button';
    button.dataset.action = name;
    button.title = label;
    button.setAttribute('aria-label', `${label} : « ${item.title} »`);
    button.disabled = waiting !== undefined || needsCategory;
    if (needsCategory) button.title = 'Choisissez d\'abord une catégorie';
    button.addEventListener('click', run);
    return button;
  };
  const generate = (kind: GenerationKind) => action(`soft ${kind}`, kind, generationKindLabel(kind), () => void accept(item, kind), !chosen.has(item.id),
    icon(GENERATION_ICONS[kind]), generationKindLabel(kind));
  const box = el('li', 'reco',
    el('div', 'reco-cover', thumbnail({ id: item.id, kind: item.kind, image: youtubeThumbnail(item.url) }), el('span', 'tag kind', icon(KIND_ICONS[item.kind] ?? 'doc'), kindLabel(item.kind))),
    el('div', 'reco-body', el('p', 'reco-subject', item.subject), title,
      el('p', 'muted reco-site', href ? new URL(href).hostname : ''), el('p', 'reco-reason', item.reason)),
    waiting
      ? el('p', 'generating', el('span', 'spinner'), waiting)
      : el('div', 'reco-actions', picker(item), generate('course'), generate('summary'),
        action('icon-button', 'keep', 'Garder dans le fil d\'attente', () => void accept(item, null), false, icon('bookmark')),
        action('icon-button danger', 'dismiss', 'Supprimer cette proposition', () => void dismiss(item), false, icon('trash'))));
  box.dataset.id = String(item.id);
  return box;
}

/** Même choix que dans le fil d'attente : nécessaire pour générer, enregistré avec l'article (CA-18). */
function picker(item: Recommendation): HTMLElement {
  const choose = (category: Category) => {
    chosen.set(item.id, category.id);
    render();
    $('reco-list').querySelector<HTMLElement>(`[data-id="${item.id}"] .category-picker > summary`)?.focus(); // la carte vient d'être recréée
  };
  return categoryPicker({
    label: `Catégorie de « ${item.title} », nécessaire pour générer`,
    categories: home.categories(),
    chosen: chosen.get(item.id),
    onChoose: choose,
    onCreated: async (category) => {
      await home.onCategoryCreated();
      choose(category);
    },
  });
}

function setBusy(item: Recommendation, text: string | null): void {
  if (text) busy.set(item.id, text);
  else busy.delete(item.id);
  render();
}

function remove(item: Recommendation): void {
  items = items.filter((i) => i !== item);
  busy.delete(item.id);
  chosen.delete(item.id);
  render();
}

/** Lit la page, l'enregistre, puis génère si demandé (CA-15). L'accès au site est demandé avant tout : le navigateur l'exige dans le clic. */
async function accept(item: Recommendation, kind: GenerationKind | null): Promise<void> {
  const category = chosen.get(item.id) ?? null;
  if (busy.has(item.id) || (kind && category === null)) return;
  say();
  let cardId: number;
  try {
    const access = await requestAccess(item.url);
    const options = kind && await askOptions(kind);
    if (kind && !options) return await access.release(); // fenêtre fermée sans choisir : rien n'est enregistré
    setBusy(item, 'Lecture de la page…');
    const saved = await readAndSave(access, item.kind, category);
    cardId = saved.cardId;
    // Page déjà enregistrée : elle garde sa carte, rangée dans la catégorie choisie
    if (saved.status === 'exists' && category !== null) await setCardCategory(cardId, category);
    await answerRecommendation(item.id, 'accepted');
    if (!kind) {
      say('Article ajouté à votre fil d\'attente.', 'ok');
    } else {
      setBusy(item, `${generationKindLabel(kind)} en préparation…`);
      try {
        const id = await generateFromCards(kind, [cardId], options!);
        say(`${generationKindLabel(kind)} prêt. `, 'ok', link(generationLink(id), '', 'Ouvrir'));
      } catch (e) {
        say(`${generationsErrorMessage(e)} L'article est gardé dans votre fil d'attente.`);
      }
    }
  } catch (e) {
    setBusy(item, null);
    return say(addErrorMessage(e));
  }
  remove(item);
  await home.onSaved().catch(() => {}); // l'article est enregistré : au pire, il apparaîtra au prochain chargement
}

async function dismiss(item: Recommendation): Promise<void> {
  try {
    await answerRecommendation(item.id, 'dismissed');
    remove(item);
  } catch (e) {
    say(recommendationErrorMessage(e));
  }
}
