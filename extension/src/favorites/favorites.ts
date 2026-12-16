// Mes Favoris (A-10, spec docs/specs/favoris.md, CA-13 et CA-14) : fil des derniers articles et vidéos des sources suivies.
import { addErrorMessage, readAndSave, requestAccess } from '../lib/add-article';
import { GENERATION_ICONS, KIND_ICONS, thumbnail } from '../lib/article-row';
import type { User } from '../lib/auth';
import { kindLabel, safeHref } from '../lib/board';
import { youtubeThumbnail } from '../lib/card-images';
import { $, el, link, say } from '../lib/dom';
import {
  dismissFeedItem, listSubscriptions, loadFeed, refreshFeed, subscribe, subscriptionErrorMessage, unsubscribe,
  type Feed, type FeedItem, type Subscription,
} from '../lib/feeds';
import { generationLink, type GenerationKind } from '../lib/generate';
import { generateFromCards, generationKindLabel, generationsErrorMessage } from '../lib/generations';
import { icon } from '../lib/icons';
import { askOptions } from '../lib/level';
import { mountShell } from '../lib/shell';

let subscriptions: Subscription[] = [];
let items: FeedItem[] = [];
/** Source affichée ; null : toutes. */
let chosen: number | null = null;
/** Élément en cours de lecture ou de génération → texte affiché. */
const busy = new Map<number, string>();
/** Change à chaque session : une réponse tardive d'un ancien compte est ignorée. */
let session = 0;

const DATE = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

function render(): void {
  const none = subscriptions.length === 0;
  $('empty').hidden = !none;
  $('manage').hidden = none;
  $('sources').hidden = none;
  const shown = chosen === null ? items : items.filter((item) => item.subscription_id === chosen);
  $('feed-empty').hidden = none || shown.length > 0 || !$('feed-loading').hidden;
  $('feed').replaceChildren(...shown.map(card));
  renderSources();
  $('subscriptions').replaceChildren(...subscriptions.map(subscriptionRow));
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

/** Titres et sources viennent des flux : texte seulement, et lien http(s) vérifié (favoris CA-11). */
function card(item: FeedItem): HTMLElement {
  const href = safeHref(item.url);
  const title = href ? link(href, 'reco-title', item.title) : el('span', 'reco-title', item.title);
  if (title instanceof HTMLAnchorElement) {
    title.target = '_blank';
    title.rel = 'noopener noreferrer';
  }
  const waiting = busy.get(item.id);
  const action = (className: string, label: string, run: () => void, ...content: (Node | string)[]) => {
    const button = el('button', className, ...content);
    button.type = 'button';
    button.title = label;
    button.setAttribute('aria-label', `${label} : « ${item.title} »`);
    button.disabled = waiting !== undefined;
    button.addEventListener('click', run);
    return button;
  };
  const generate = (kind: GenerationKind) => action(`soft ${kind}`, generationKindLabel(kind), () => void accept(item, kind),
    icon(GENERATION_ICONS[kind]), generationKindLabel(kind));
  const date = new Date(item.published_at);
  const box = el('li', 'reco',
    el('div', 'reco-cover', thumbnail({ id: item.id, kind: item.kind, image: youtubeThumbnail(item.url) }),
      el('span', 'tag kind', icon(KIND_ICONS[item.kind] ?? 'doc'), kindLabel(item.kind))),
    el('div', 'reco-body', el('p', 'reco-subject', item.source), title,
      el('p', 'muted reco-site', `${href ? new URL(href).hostname : ''} · ${DATE.format(date)}`)),
    waiting
      ? el('p', 'generating', el('span', 'spinner'), waiting)
      : el('div', 'reco-actions', generate('course'), generate('summary'),
        item.saved
          ? savedMark()
          : action('icon-button', 'Garder dans le fil d\'attente', () => void accept(item, null), icon('bookmark')),
        action('icon-button danger', 'Supprimer du fil', () => void dismiss(item), icon('trash'))));
  box.dataset.id = String(item.id);
  return box;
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
  const read = subscription.refreshed_at ? `lu le ${DATE.format(new Date(subscription.refreshed_at))}` : 'pas encore lu';
  return el('li', '', icon(subscription.kind === 'youtube' ? 'play' : 'rss'),
    el('div', 'subscription-text', name, el('span', 'muted', `${subscription.kind === 'youtube' ? 'Chaîne YouTube' : 'Flux RSS ou Atom'} · ${read}`)), remove);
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
      const [loaded, feed] = await Promise.all([listSubscriptions(), loadFeed()]);
      if (current !== session) return;
      subscriptions = loaded;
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
  try {
    await dismissFeedItem(item.id);
    items = items.filter((i) => i !== item);
    render();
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
  if (busy.has(item.id)) return;
  say();
  let cardId: number;
  let options: Awaited<ReturnType<typeof askOptions>> = null;
  try {
    const access = await requestAccess(item.url);
    options = kind && await askOptions(kind);
    if (kind && !options) return await access.release(); // fenêtre fermée sans choisir : rien n'est enregistré
    setBusy(item, 'Lecture de la page…');
    ({ cardId } = await readAndSave(access, item.kind));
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
  if (user) void load();
});
