// Popup : formulaires de connexion et d'inscription sans jeton (B-02) ;
// avec jeton, enregistrement de la page courante (B-04), « Résumer » et « Cours » (B-08).
import { api, ApiError } from '../lib/api';
import { authErrorMessage, logout, type User } from '../lib/auth';
import { mountAuthForms } from '../lib/auth-forms';
import { UnsupportedPageError, type Extracted, type Kind } from '../lib/page-support';
import { extractTab, withTranscript } from '../lib/extract-tab';
import { youtubeThumbnail } from '../lib/card-images';
import type { GenerateRequest, GenerateResponse, GenerationKind } from '../lib/generate';
import { kindLabel } from '../lib/board';
import { askOptions } from '../lib/level';
import { fillIcons, icon } from '../lib/icons';
import { KIND_ICONS } from '../lib/article-row';
import { mountPasswordToggles } from '../lib/password-field';
import { libraryLink, listCategories, saveCard, saveErrorMessage, type SaveResult } from '../lib/save-card';
import { getToken, onTokenChange } from '../lib/storage';
import { listSubscriptions, subscribe, subscriptionErrorMessage, type DetectedFeed } from '../lib/feeds';
import { link } from '../lib/dom';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
mountPasswordToggles();
const loginView = $('login-view');
const mainView = $('main-view');
const welcome = $('welcome');
const status = $('status');
const unsupportedHelp = $('unsupported-help');
const pageForm = $<HTMLFormElement>('page-form');
const kindSelect = $<HTMLSelectElement>('page-kind');
const categorySelect = $<HTMLSelectElement>('page-category');
const saveButton = $<HTMLButtonElement>('save');
const saveBlock = $('save-block');
const details = $<HTMLDetailsElement>('page-details');
const help = $('help');
const helpToggle = $('help-toggle');
const saveResult = $('save-result');
const loading = $('loading');
const generateButtons = [$<HTMLButtonElement>('summarize'), $<HTMLButtonElement>('course')];
const generating = $('generating');
let currentPage: Extracted | null = null;
let currentTab: number | undefined;

function say(message = '', kind: 'ok' | 'error' | 'muted' = 'error'): void {
  status.textContent = message; // textContent : jamais de HTML venant de l'API (popup CA-8)
  status.className = kind;
}

function showUser(user: User): void {
  welcome.textContent = `Connecté en tant que ${user.first_name} ${user.last_name}`;
}

async function render(token: string | null): Promise<void> {
  loginView.hidden = token !== null;
  mainView.hidden = token === null;
  $('options-link').hidden = token === null; // écran de connexion : seulement les formulaires (popup CA-1)
  if (token === null) {
    // Retour aux formulaires : toujours sur la connexion, même après une inscription.
    showForm(false); // efface aussi le message de l'écran précédent (auth CA-24)
    welcome.textContent = '';
    pageForm.hidden = true;
    saveResult.hidden = true;
    unsupportedHelp.hidden = true;
    return;
  }
  // Vérifie le jeton : un 401 l'efface et onTokenChange ramène aux formulaires (auth CA-10).
  try {
    showUser((await api<{ user: User }>('/me')).user);
  } catch (e) {
    say(authErrorMessage(e));
    return;
  }
  await loadPage();
}

/** Onglet visé : l'onglet actif, ou celui passé en paramètre (?tabId=…) par le contrôle automatique. */
async function targetTab(): Promise<chrome.tabs.Tab | undefined> {
  const tabId = Number(new URLSearchParams(location.search).get('tabId'));
  if (tabId) return chrome.tabs.get(tabId);
  return (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
}

/** Icône et nom du type affichés sous le titre : ceux détectés, puis ceux choisis. */
function showKind(): void {
  const kind = kindSelect.value as Kind;
  $('page-icon').replaceChildren(icon(KIND_ICONS[kind]));
  $('page-kind-label').textContent = kindLabel(kind);
}
kindSelect.addEventListener('change', showKind);

// Aide « ? » (popup CA-11) : ouverte au survol ; un clic la garde ouverte, un second la ferme.
let helpPinned = false;
let helpTimer: ReturnType<typeof setTimeout> | undefined;
function showHelp(visible: boolean): void {
  clearTimeout(helpTimer);
  help.hidden = !visible;
  helpToggle.setAttribute('aria-expanded', String(visible));
}
helpToggle.addEventListener('click', () => {
  helpPinned = !helpPinned;
  showHelp(helpPinned);
});
for (const element of [helpToggle, help]) {
  element.addEventListener('pointerenter', () => showHelp(true));
  // Court délai : le temps de passer du « ? » au texte de l'aide.
  element.addEventListener('pointerleave', () => {
    if (!helpPinned) helpTimer = setTimeout(() => showHelp(false), 200);
  });
}

/** Extrait la page et charge les catégories ; en cas d'échec, seul le message s'affiche (CA-4). */
async function loadPage(): Promise<void> {
  pageForm.hidden = true;
  saveResult.hidden = true;
  $('follow').hidden = true;
  saveBlock.hidden = false;
  details.hidden = false;
  details.open = false;
  unsupportedHelp.hidden = true;
  loading.hidden = false;
  try {
    const tab = await targetTab();
    const [page, categories] = await Promise.all([extractTab(tab ?? {}), listCategories()]);
    currentPage = page;
    currentTab = tab?.id;
    $('page-title').textContent = page.title; // textContent : la page n'est pas fiable (popup CA-8)
    $('page-domain').textContent = new URL(page.url).hostname;
    kindSelect.value = page.kind;
    showKind();
    categorySelect.length = 1; // garde « Sans catégorie »
    for (const c of categories) categorySelect.add(new Option(c.name, String(c.id)));
    saveButton.disabled = false;
    pageForm.hidden = false;
    await Promise.all([showPendingGeneration(page.url), showFollow(tab?.id, page.url)]);
  } catch (e) {
    // Page non prise en charge : rien n'est cassé, on l'annonce comme une information, avec la marche à suivre.
    const unsupported = e instanceof UnsupportedPageError;
    say(saveErrorMessage(e), unsupported ? 'muted' : 'error');
    unsupportedHelp.hidden = !unsupported;
  } finally {
    loading.hidden = true;
  }
}

/** Vidéo YouTube : ajoute sa transcription, et le dit quand elle n'existe pas (extraction CA-9). Les autres pages sont déjà complètes. */
async function readVideo(page: Extracted): Promise<Extracted> {
  say();
  if (!youtubeThumbnail(page.url) || page.transcript) return page;
  say('Lecture de la transcription de la vidéo…', 'muted');
  const complete = await withTranscript(currentTab, page);
  if (complete.transcript) say('Transcription de la vidéo ajoutée.', 'ok');
  else say("Cette vidéo n'a pas de transcription : seuls son titre et sa description sont utilisés.", 'muted');
  currentPage = complete;
  return complete;
}

const KIND_TEXT: Record<GenerationKind, string> = { summary: 'du résumé', course: 'du cours' };

/** Pendant une génération : boutons désactivés et indicateur d'attente (popup CA-6). */
function setGenerating(kind: GenerationKind | null): void {
  for (const b of [saveButton, ...generateButtons]) b.disabled = kind !== null;
  generating.hidden = kind === null;
  if (kind) $('generating-text').textContent = `Génération ${KIND_TEXT[kind]} en cours… Le résultat s'ouvrira dans un onglet, vous pouvez fermer ce popup.`;
}

/** Popup rouvert pendant une génération de cette page, ou erreur survenue popup fermé. */
async function showPendingGeneration(url: string): Promise<void> {
  const { busy } = await chrome.runtime.sendMessage({ type: 'generation-status', url });
  setGenerating(busy);
  const { generationError } = await chrome.storage.local.get('generationError');
  if (generationError && !busy) {
    say(String(generationError));
    await chrome.storage.local.remove('generationError');
    await chrome.action.setBadgeText({ text: '' });
  }
}

for (const button of generateButtons) {
  button.addEventListener('click', async () => {
    if (!currentPage || button.disabled || !generating.hidden) return; // un deuxième clic n'envoie rien
    const kind = button.dataset.kind as GenerationKind;
    const options = await askOptions(kind);
    if (options === null) return; // fenêtre fermée sans choisir
    setGenerating(kind);
    const page = await readVideo(currentPage);
    const request: GenerateRequest = {
      page,
      kind,
      options,
      cardKind: kindSelect.value as Kind,
      categoryId: categorySelect.value ? Number(categorySelect.value) : null,
    };
    const response: GenerateResponse = await chrome.runtime.sendMessage({ type: 'generate', request });
    if (response.status === 'done') return window.close(); // la génération s'est ouverte dans un onglet
    if (response.status === 'busy') return; // déjà en cours : on garde l'indicateur
    await chrome.storage.local.remove('generationError');
    await chrome.action.setBadgeText({ text: '' });
    setGenerating(null);
    say(response.message);
  });
}

function showResult(result: SaveResult): void {
  $('save-message').textContent = result.status === 'saved' ? 'Enregistré' : 'Déjà enregistrée';
  $<HTMLAnchorElement>('open-card').dataset.card = String(result.cardId);
  saveBlock.hidden = true;
  details.hidden = true; // le lien est enregistré : la suite se passe dans la bibliothèque (popup CA-10)
  saveResult.hidden = false;
}

pageForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!currentPage || saveButton.disabled) return;
  saveButton.disabled = true; // un deuxième clic n'envoie rien
  const page = await readVideo(currentPage);
  try {
    const categoryId = categorySelect.value ? Number(categorySelect.value) : null;
    showResult(await saveCard(page, { kind: kindSelect.value as Kind, categoryId }));
  } catch (e) {
    say(saveErrorMessage(e));
    saveButton.disabled = false;
  }
});

$('open-card').addEventListener('click', async (event) => {
  event.preventDefault();
  const id = Number((event.currentTarget as HTMLElement).dataset.card);
  await chrome.tabs.create({ url: chrome.runtime.getURL(libraryLink(id)) });
  window.close();
});

const showForm = mountAuthForms(say, showUser);

$('logout').addEventListener('click', () => void logout());


// --- Mes Favoris (A-10, favoris CA-12) : s'abonner au flux de la page ---
const subscribeButton = $<HTMLButtonElement>('subscribe');
let followUrl: string | null = null;

function followState(state: 'none' | 'ready' | 'busy' | 'done', ...status: (Node | string)[]): void {
  subscribeButton.disabled = state !== 'ready';
  subscribeButton.classList.toggle('done', state === 'done');
  $('subscribe-label').textContent = state === 'done' ? 'Abonné' : state === 'busy' ? 'Abonnement…' : "S'abonner";
  $('follow-status').className = 'muted';
  $('follow-status').replaceChildren(...status);
}
const favoritesLink = (label = 'Voir Mes Favoris') => {
  const a = link('#', '', label);
  a.addEventListener('click', (event) => { event.preventDefault(); void openPage('favorites.html'); });
  return a;
};

/** Flux annoncé par la page ; déjà suivi ou non. Une erreur ici ne gêne pas l'enregistrement : le bloc reste caché. */
async function showFollow(tabId: number | undefined, pageUrl: string): Promise<void> {
  followUrl = null;
  if (tabId === undefined) return;
  try {
    const [injection] = await chrome.scripting.executeScript({ target: { tabId }, func: () => (globalThis as any).__mindboardFeed() });
    const feed = injection?.result as DetectedFeed | null;
    if (!feed) {
      followState('none', "Cette page n'annonce pas de flux à suivre.");
    } else {
      // Sur YouTube sans chaîne trouvée dans la page, l'API relira la page pour la trouver
      followUrl = feed.url ?? pageUrl;
      const subscriptions = feed.url ? await listSubscriptions() : [];
      const known = subscriptions.find((s) => s.feed_url === feed.url);
      if (known) followState('done', `Vous suivez « ${known.title} ». `, favoritesLink());
      else followState('ready', feed.youtube ? 'Suivez les nouvelles vidéos de cette chaîne.' : 'Suivez les nouveaux articles de ce site.');
    }
    $('follow').hidden = false;
  } catch {
    $('follow').hidden = true;
  }
}

subscribeButton.addEventListener('click', async () => {
  if (!followUrl || subscribeButton.disabled) return;
  followState('busy', 'Lecture du flux…');
  try {
    const subscription = await subscribe(followUrl);
    followState('done', `Les nouveautés de « ${subscription.title} » arrivent dans `, favoritesLink('Mes Favoris'), '.');
  } catch (e) {
    const message = subscriptionErrorMessage(e);
    if (e instanceof ApiError && e.code === 'SUBSCRIPTION_EXISTS') return followState('done', message, ' ', favoritesLink());
    followState('ready', message);
    $('follow-status').className = 'error';
  }
});

async function openPage(page: string): Promise<void> {
  await chrome.tabs.create({ url: chrome.runtime.getURL(page) });
  window.close();
}

for (const [button, page] of [['open-home', 'home.html'], ['open-library', 'library.html'], ['open-favorites', 'favorites.html'], ['open-whiteboard', 'whiteboard.html']]) {
  $(button).addEventListener('click', () => void openPage(page));
}
for (const link of document.querySelectorAll('.open-options')) {
  link.addEventListener('click', (e) => { e.preventDefault(); void chrome.runtime.openOptionsPage(); });
}

fillIcons();
onTokenChange((token) => void render(token));
await render(await getToken());
