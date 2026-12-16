// Mes Favoris (A-10, spec docs/specs/favoris.md, CA-13 et CA-14) : fil des derniers articles et vidéos des sources suivies.
import { askDelete } from '../lib/confirm';
import { addErrorMessage, readAndSave, requestAccess } from '../lib/add-article';
import type { User } from '../lib/auth';
import { safeHref, setCardCategory, type Category } from '../lib/board';
import { youtubeThumbnail } from '../lib/card-images';
import { generateButton, iconAction, mediaCard } from '../lib/ui';
import { categoryPicker } from '../lib/category-picker';
import { $, el, link, say } from '../lib/dom';
import { openModal } from '../lib/modal';
import {
  dismissFeedItem, listSubscriptions, loadFeed, refreshFeed, subscribe, subscriptionErrorMessage, unsubscribe,
  type Feed, type FeedItem, type Subscription,
} from '../lib/feeds';
import { generationLink, type GenerationKind } from '../lib/generate';
import { generateFromCards, generationKindLabel, generationsErrorMessage } from '../lib/generations';
import { icon } from '../lib/icons';
import { askOptions } from '../lib/level';
import { listCategories } from '../lib/save-card';
import { mountShell } from '../lib/shell';

let subscriptions: Subscription[] = [];
let items: FeedItem[] = [];
/** Source affichée ; null : toutes. */
let chosen: number | null = null;
/** Corps de la fenêtre « Mes sources » tant qu'elle est ouverte (CA-13). */
let sourcesBody: HTMLElement | null = null;
/** Élément en cours de lecture ou de génération → texte affiché. */
const busy = new Map<number, string>();
let categories: Category[] = [];
/** Catégorie choisie, pas encore enregistrée : identifiant d'élément → identifiant de catégorie. */
const picked = new Map<number, number>();
/** Change à chaque session : une réponse tardive d'un ancien compte est ignorée. */
let session = 0;

const DATE = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

function render(): void {
  const none = subscriptions.length === 0;
  $('empty').hidden = !none;
  $('show-sources').hidden = none;
  $('sources').hidden = none;
  const shown = chosen === null ? items : items.filter((item) => item.subscription_id === chosen);
  $('feed-empty').hidden = none || shown.length > 0 || !$('feed-loading').hidden;
  $('feed').replaceChildren(...shown.map(card));
  renderSources();
  sourcesBody?.replaceChildren(...subscriptions.map(subscriptionRow));
}

/** Une pastille par source, avec son nombre d'éléments : un clic n'affiche qu'elle. */
function renderSources(): void {
  const chip = (value: number | null, name: string, total: number, kind?: Subscription['kind']) => {
    const button = el('button', 'category-chip', icon(value === null ? 'tiles' : kind === 'youtube' ? 'play' : 'rss'),
      el('span', 'name', name), el('span', 'count', String(total)));
    button.type = 'button';
    button.setAttribute('aria-pressed', String(value === chosen));
    button.addEventListener('click', () => {
      chosen = value;
      render();
    });
    return button;
  };
  $('sources').replaceChildren(chip(null, 'Toutes', items.length),
    ...subscriptions.map((s) => chip(s.id, s.title, items.filter((item) => item.subscription_id === s.id).length, s.kind)));
}

function card(item: FeedItem): HTMLElement {
  const href = safeHref(item.url);
  const waiting = busy.get(item.id);
  const common = { subject: item.title, disabled: waiting !== undefined };
  const generate = (kind: GenerationKind) => generateButton(kind, {
    ...common,
    blocked: picked.has(item.id) ? undefined : 'Choisissez d\'abord une catégorie',
    onClick: () => void accept(item, kind),
  });
  return mediaCard({
    ...item,
    image: youtubeThumbnail(item.url),
    eyebrow: item.source,
    // Le domaine d'une vidéo YouTube n'apprend rien : la source et la date suffisent.
    meta: [href && !youtubeThumbnail(item.url) ? new URL(href).hostname : '', DATE.format(new Date(item.published_at))].filter(Boolean).join(' · '),
    waiting,
    actions: () => [picker(item), generate('course'), generate('summary'),
      item.saved
        ? savedMark()
        : iconAction('keep', 'clock', { ...common, label: 'Garder dans le fil d\'attente', onClick: () => void accept(item, null) }),
      iconAction('dismiss', 'trash', { ...common, label: 'Supprimer du fil', onClick: () => void dismiss(item) }, true)],
  });
}

/** Comme une recommandation de l'accueil : nécessaire pour générer, enregistrée avec l'article (CA-14). */
function picker(item: FeedItem): HTMLElement {
  const choose = (category: Category) => {
    picked.set(item.id, category.id);
    render();
    $('feed').querySelector<HTMLElement>(`[data-id="${item.id}"] .category-picker > summary`)?.focus(); // la carte vient d'être recréée
  };
  return categoryPicker({
    label: `Catégorie de « ${item.title} », nécessaire pour générer`,
    categories,
    chosen: picked.get(item.id),
    onChoose: choose,
    onCreated: async (category) => {
      categories = await listCategories();
      choose(category);
    },
  });
}

/** Déjà une carte : une coche, de la taille d'un bouton, pour garder les actions sur une ligne. */
function savedMark(): HTMLElement {
  const mark = el('span', 'saved-mark', icon('check'));
  mark.title = 'Déjà enregistré dans votre bibliothèque';
  mark.setAttribute('role', 'img');
  mark.setAttribute('aria-label', 'Déjà enregistré');
  return mark;
}

function subscriptionRow(subscription: Subscription): HTMLElement {
  const site = subscription.site_url ? safeHref(subscription.site_url) : null;
  const name = site ? link(site, 'subscription-title', subscription.title) : el('span', 'subscription-title', subscription.title);
  if (name instanceof HTMLAnchorElement) {
    name.target = '_blank';
    name.rel = 'noopener noreferrer';
  }
  const remove = el('button', 'icon-button danger', icon('trash'));
  remove.type = 'button';
  remove.title = 'Se désabonner';
  remove.setAttribute('aria-label', `Se désabonner de « ${subscription.title} »`);
  remove.addEventListener('click', () => void stopFollowing(subscription));
  const read = subscription.refreshed_at ? DATE.format(new Date(subscription.refreshed_at)) : 'Pas encore lu';
  const kind = el('span', 'source-kind', icon(subscription.kind === 'youtube' ? 'play' : 'rss'), subscription.kind === 'youtube' ? 'Chaîne YouTube' : 'Flux RSS ou Atom');
  return el('tr', '', el('td', '', name), el('td', '', kind), el('td', '', read), el('td', 'table-actions', remove));
}

/** Les abonnements en tableau, dans une fenêtre (CA-13). */
function openSources(): void {
  if (sourcesBody) return;
  const head = ['Source', 'Type', 'Dernière lecture', 'Actions'].map((label) => el('th', '', label));
  sourcesBody = el('tbody', '', ...subscriptions.map(subscriptionRow));
  openModal('Mes sources', [el('div', 'table-scroll', el('table', 'data-table', el('thead', '', el('tr', '', ...head)), sourcesBody))],
    { className: 'wide', onClose: () => { sourcesBody = null; } });
}

function show(feed: Feed): void {
  items = feed.items;
  const failed = feed.failed ?? [];
  const names = subscriptions.filter((s) => failed.includes(s.id)).map((s) => `« ${s.title} »`);
  $('feed-failed').textContent = names.length ? `Sans réponse pour le moment : ${names.join(', ')}. Leurs anciens éléments restent affichés.` : '';
  $('feed-failed').hidden = names.length === 0;
  render();
}

/** Fil déjà connu tout de suite, puis relecture des sources à relire (ou de toutes, avec `force`). */
async function load(force = false): Promise<void> {
  const current = ++session;
  try {
    if (!force) {
      const [loaded, feed, mine] = await Promise.all([listSubscriptions(), loadFeed(), listCategories()]);
      if (current !== session) return;
      subscriptions = loaded;
      categories = mine;
      show(feed);
      if (feed.due === 0) return;
    }
    $('feed-loading').hidden = false;
    render();
    const feed = await refreshFeed(force);
    if (current !== session) return;
    subscriptions = await listSubscriptions(); // titres et dates de lecture à jour
    $('feed-loading').hidden = true;
    show(feed);
  } catch (e) {
    if (current !== session) return;
    $('feed-loading').hidden = true;
    render();
    say(subscriptionErrorMessage(e));
  }
}

$('refresh').addEventListener('click', async () => {
  const button = $<HTMLButtonElement>('refresh');
  if (button.disabled) return;
  button.disabled = true;
  say();
  await load(true);
  button.disabled = false;
});

// --- S'abonner par adresse ---
const form = $<HTMLFormElement>('follow-form');
const input = $<HTMLInputElement>('follow-url');
const followStatus = (kind: string, ...content: (Node | string)[]) => {
  $('follow-status').className = kind;
  $('follow-status').replaceChildren(...content);
};
$('show-follow').addEventListener('click', () => {
  form.hidden = false;
  followStatus('');
  input.focus();
});
$('show-sources').addEventListener('click', openSources);
$('follow-cancel').addEventListener('click', () => { form.hidden = true; });
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  if (submit.disabled) return;
  const text = input.value.trim();
  const url = /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`;
  submit.disabled = true;
  followStatus('', el('span', 'spinner'), ' Recherche du flux…');
  try {
    const subscription = await subscribe(url);
    input.value = '';
    followStatus('ok', `Abonné à « ${subscription.title} ».`);
    await load();
  } catch (e) {
    followStatus('error', subscriptionErrorMessage(e));
  } finally {
    submit.disabled = false;
  }
});

async function stopFollowing(subscription: Subscription): Promise<void> {
  if (!await askDelete(`Ne plus suivre « ${subscription.title} » ?`, 'Ses articles quittent le fil. Ceux que vous avez gardés restent dans votre bibliothèque.', 'Se désabonner')) return;
  try {
    await unsubscribe(subscription.id);
    subscriptions = subscriptions.filter((s) => s.id !== subscription.id);
    items = items.filter((item) => item.subscription_id !== subscription.id);
    if (chosen === subscription.id) chosen = null;
    render();
    say(`Vous ne suivez plus « ${subscription.title} ».`, 'ok');
  } catch (e) {
    say(subscriptionErrorMessage(e));
  }
}

/** Retire l'élément du fil ; il ne reviendra pas au prochain rafraîchissement (CA-15). */
async function dismiss(item: FeedItem): Promise<void> {
  if (!await askDelete(`Supprimer « ${item.title} » du fil ?`, 'Il ne reviendra pas à la prochaine actualisation.')) return;
  try {
    await dismissFeedItem(item.id);
    items = items.filter((i) => i !== item);
    render();
    say('Élément supprimé du fil.', 'ok');
  } catch (e) {
    say(subscriptionErrorMessage(e));
  }
}

// --- Garder, Résumé, Cours (CA-14), comme une recommandation de l'accueil ---
function setBusy(item: FeedItem, text: string | null): void {
  if (text) busy.set(item.id, text);
  else busy.delete(item.id);
  render();
}

/** Lit la page, l'enregistre, puis génère si demandé. L'accès au site est demandé avant tout : le navigateur l'exige dans le clic. */
async function accept(item: FeedItem, kind: GenerationKind | null): Promise<void> {
  const category = picked.get(item.id) ?? null;
  if (busy.has(item.id) || (kind && category === null)) return;
  say();
  let cardId: number;
  let options: Awaited<ReturnType<typeof askOptions>> = null;
  try {
    const url = await requestAccess(item.url);
    options = kind && await askOptions(kind);
    if (kind && !options) return; // fenêtre fermée sans choisir : rien n'est enregistré
    setBusy(item, 'Lecture de la page…');
    const saved = await readAndSave(url, item.kind, category);
    cardId = saved.cardId;
    // Page déjà enregistrée : elle garde sa carte, rangée dans la catégorie choisie
    if (saved.status === 'exists' && category !== null) await setCardCategory(cardId, category);
  } catch (e) {
    setBusy(item, null);
    return say(addErrorMessage(e));
  }
  item.saved = true;
  if (!kind) {
    setBusy(item, null);
    return say('Ajouté à votre fil d\'attente.', 'ok');
  }
  setBusy(item, `${generationKindLabel(kind)} en préparation…`);
  try {
    const id = await generateFromCards(kind, [cardId], options!);
    say(`${generationKindLabel(kind)} prêt. `, 'ok', link(generationLink(id), '', 'Ouvrir'));
  } catch (e) {
    say(`${generationsErrorMessage(e)} L'article est gardé dans votre fil d'attente.`);
  } finally {
    setBusy(item, null);
  }
}

await mountShell((user: User | null) => {
  $('logged-out').hidden = user !== null;
  $('content').hidden = user === null;
  for (const id of ['refresh', 'show-follow']) $(id).hidden = user === null;
  busy.clear();
  picked.clear();
  if (user) void load();
});
