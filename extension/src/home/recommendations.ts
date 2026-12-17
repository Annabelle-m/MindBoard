// Encart « Recommandé pour vous » de l'accueil (A-09, spec docs/specs/recommandations.md, CA-14 à CA-16).
import { askDelete } from '../lib/confirm';
import { addErrorMessage, readAndSave, requestAccess } from '../lib/add-article';
import { safeHref, setCardCategory, type Category } from '../lib/board';
import { youtubeThumbnail } from '../lib/card-images';
import { generateButton, iconAction, mediaCard } from '../lib/ui';
import { categoryPicker } from '../lib/category-picker';
import { $, el, link, say } from '../lib/dom';
import { generationLink, type GenerationKind } from '../lib/generate';
import { generateFromCards, generationKindLabel, generationsErrorMessage } from '../lib/generations';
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
/** Position, dans le carrousel, de la proposition affichée (CA-19). */
let currentSlide = 0;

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
  currentSlide = 0;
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
  render();
}

/** Une catégorie vient d'être créée sur l'accueil : elle apparaît aussi dans les listes des propositions. */
export function refreshCategoryPickers(): void {
  if (items.length > 0) render();
}

function render(): void {
  currentSlide = Math.min(currentSlide, Math.max(items.length - 1, 0));
  $('reco-list').replaceChildren(...items.map(card));
  $('reco-dots').hidden = items.length < 2;
  $('reco-dots').replaceChildren(...items.map((item, index) => {
    const dot = el('button');
    dot.type = 'button';
    dot.setAttribute('aria-label', `Proposition ${index + 1} sur ${items.length} : ${item.title}`);
    dot.addEventListener('click', () => {
      currentSlide = index;
      showSlide();
    });
    return dot;
  }));
  showSlide();
  $('reco-empty').hidden = items.length > 0 || !$('reco-setup').hidden;
}

/** Toutes les propositions sont dans la page ; une seule est montrée. */
function showSlide(): void {
  [...$('reco-list').children].forEach((slide, index) => { (slide as HTMLElement).hidden = index !== currentSlide; });
  [...$('reco-dots').children].forEach((dot, index) => dot.setAttribute('aria-current', String(index === currentSlide)));
}

/** Défilement automatique (CA-19), jamais pendant qu'on s'en sert. */
const SLIDE_MS = 6000;
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  setInterval(() => {
    // :focus-visible : un point cliqué à la souris garde le focus sans devoir arrêter le défilement
    const inUse = $('reco').matches(':hover') || $('reco').querySelector(':focus-visible, details[open]') !== null || document.querySelector('dialog[open]') !== null;
    if (inUse || items.length < 2) return;
    currentSlide = (currentSlide + 1) % items.length;
    showSlide();
  }, SLIDE_MS);
}

function card(item: Recommendation): HTMLElement {
  const href = safeHref(item.url);
  const waiting = busy.get(item.id);
  const common = { subject: item.title, disabled: waiting !== undefined };
  const generate = (kind: GenerationKind) => generateButton(kind, {
    ...common,
    blocked: chosen.has(item.id) ? undefined : 'Choisissez d\'abord une catégorie',
    onClick: () => void accept(item, kind),
  });
  return mediaCard({
    ...item,
    image: youtubeThumbnail(item.url),
    eyebrow: item.subject,
    meta: href ? new URL(href).hostname : '',
    waiting,
    actions: () => [picker(item), generate('course'), generate('summary'),
      iconAction('keep', 'clock', { ...common, label: 'Garder dans le fil d\'attente', onClick: () => void accept(item, null) }),
      iconAction('dismiss', 'trash', { ...common, label: 'Supprimer cette proposition', onClick: () => void dismiss(item) }, true)],
  });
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
    const url = await requestAccess(item.url);
    const options = kind && await askOptions(kind);
    if (kind && !options) return; // fenêtre fermée sans choisir : rien n'est enregistré
    setBusy(item, 'Lecture de la page…');
    const saved = await readAndSave(url, item.kind, category);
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
  if (!await askDelete(`Supprimer la proposition « ${item.title} » ?`)) return;
  try {
    await answerRecommendation(item.id, 'dismissed');
    remove(item);
    say('Proposition supprimée.', 'ok');
  } catch (e) {
    say(recommendationErrorMessage(e));
  }
}
