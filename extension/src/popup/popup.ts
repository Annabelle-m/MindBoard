// Popup : formulaires de connexion et d'inscription sans jeton (B-02) ;
// avec jeton, enregistrement de la page courante (B-04), « Résumer » et « Cours » (B-08).
import { api, ApiError } from '../lib/api';
import { authErrorMessage, logout, type User } from '../lib/auth';
import { mountAuthForms } from '../lib/auth-forms';
import { UnsupportedPageError, type Extracted, type Kind } from '../lib/page-support';
import { extractTab, withTranscript } from '../lib/extract-tab';
import { youtubeThumbnail } from '../lib/card-images';
import type { GenerateRequest, GenerateResponse, GenerationKind } from '../lib/generate';
import { boardErrorMessage, createCategory, kindLabel, type Category } from '../lib/board';
import { nextColor } from '../lib/category-colors';
import { askOptions } from '../lib/level';
import { fillIcons, icon } from '../lib/icons';
import { pageThumbnail } from '../lib/ui';
import { mountPasswordToggles } from '../lib/password-field';
import { libraryLink, queueLink, listCategories, saveCard, saveErrorMessage, type SaveResult } from '../lib/save-card';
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
const account = $<HTMLDetailsElement>('account');
let categories: Category[] = [];
/** Catégorie choisie ; null : sans catégorie. */
let chosenCategory: number | null = null;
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
  $('initials').textContent = `${user.first_name.charAt(0)}${user.last_name.charAt(0)}`.toUpperCase();
  welcome.textContent = `Connecté en tant que ${user.first_name} ${user.last_name}`;
}

async function render(token: string | null): Promise<void> {
  loginView.hidden = token !== null;
  mainView.hidden = token === null;
  // Écran de connexion : seulement les formulaires, sans compte ni aide (popup CA-1)
  account.hidden = token === null;
  account.open = false;
  helpToggle.hidden = token === null;
  helpPinned = false;
  showHelp(false);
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
  $('page-icon').replaceChildren(pageThumbnail(kind, currentPage?.url ?? '', currentPage?.image));
  $('page-kind-label').textContent = kindLabel(kind);
}
kindSelect.addEventListener('change', showKind);

// --- Catégorie : une pastille par catégorie, et « Nouvelle » pour en créer une ---
const newCategory = $('new-category');
const newName = $<HTMLInputElement>('new-category-name');
const newAdd = $<HTMLButtonElement>('new-category-add');

function chip(className: string, label: string, run: () => void, ...content: (Node | string)[]): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.append(...content, label); // texte seulement (popup CA-8)
  button.addEventListener('click', run);
  return button;
}

function renderCategories(): void {
  const chips = categories.map((category) => {
    const dot = document.createElement('i');
    dot.style.background = category.color;
    const button = chip('chip', category.name, () => {
      chosenCategory = chosenCategory === category.id ? null : category.id; // un second clic l'enlève
      renderCategories();
      $('page-category').querySelector<HTMLElement>(`[data-id="${category.id}"]`)?.focus();
    }, dot);
    button.dataset.id = String(category.id);
    button.setAttribute('aria-pressed', String(category.id === chosenCategory));
    return button;
  });
  const add = chip('chip add', 'Nouvelle', () => {
    newCategory.hidden = !newCategory.hidden;
    if (!newCategory.hidden) newName.focus();
  }, icon('plus'));
  $('page-category').replaceChildren(...chips, add);
}

async function addCategory(): Promise<void> {
  if (!newName.value.trim() || newAdd.disabled) return;
  newAdd.disabled = true;
  say();
  try {
    const created = await createCategory({ name: newName.value, color: nextColor(categories) });
    categories = await listCategories();
    chosenCategory = created.id;
    newName.value = '';
    newCategory.hidden = true;
    renderCategories();
  } catch (e) {
    say(boardErrorMessage(e));
  } finally {
    newAdd.disabled = false;
  }
}
newAdd.addEventListener('click', () => void addCategory());
newName.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  event.preventDefault(); // Entrée crée la catégorie, sans enregistrer le lien
  void addCategory();
});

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
  newCategory.hidden = true;
  chosenCategory = null;
  details.hidden = false;
  details.open = false;
  unsupportedHelp.hidden = true;
  loading.hidden = false;
  try {
    const tab = await targetTab();
    const [page, mine] = await Promise.all([extractTab(tab ?? {}), listCategories()]);
    currentPage = page;
    currentTab = tab?.id;
    $('page-title').textContent = page.title; // textContent : la page n'est pas fiable (popup CA-8)
    $('page-domain').textContent = new URL(page.url).hostname;
    kindSelect.value = page.kind;
    showKind();
    categories = mine;
    renderCategories();
    saveButton.disabled = false;
    pageForm.hidden = false;
    saveButton.focus(); // « Entrée » enregistre le lien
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
      categoryId: chosenCategory,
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
  const saved = result.status === 'saved';
  const where = saved ? categories.find((c) => c.id === chosenCategory)?.name : undefined;
  $('save-message').textContent = saved ? 'Enregistré' : 'Déjà enregistrée';
  $('save-where').textContent = where ? ` dans ${where}` : '';
  $('save-detail').textContent = saved ? "Dans votre fil d'attente" : 'Elle est dans votre bibliothèque';
  $<HTMLAnchorElement>('open-card').dataset.card = String(result.cardId);
  // Un nouveau lien attend dans le fil d'attente ; une page déjà connue est dans la bibliothèque (CA-10)
  $<HTMLAnchorElement>('open-card').dataset.page = saved ? queueLink(result.cardId) : libraryLink(result.cardId);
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
    showResult(await saveCard(page, { kind: kindSelect.value as Kind, categoryId: chosenCategory }));
  } catch (e) {
    say(saveErrorMessage(e));
    saveButton.disabled = false;
  }
});

$('open-card').addEventListener('click', async (event) => {
  event.preventDefault();
  await chrome.tabs.create({ url: chrome.runtime.getURL((event.currentTarget as HTMLElement).dataset.page!) });
  window.close();
});

const showForm = mountAuthForms(say, showUser);

$('logout').addEventListener('click', () => void logout());
// Menu du compte : un clic ailleurs ou Échap le referme.
document.addEventListener('click', (event) => {
  if (!account.contains(event.target as Node)) account.open = false;
});
account.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  event.preventDefault();
  account.open = false;
  account.querySelector('summary')!.focus();
});


// --- Mes Favoris (A-10, favoris CA-12) : s'abonner au flux de la page ---
const subscribeButton = $<HTMLButtonElement>('subscribe');
let followUrl: string | null = null;

function followState(state: 'none' | 'ready' | 'busy' | 'done', ...status: (Node | string)[]): void {
  subscribeButton.disabled = state !== 'ready';
  subscribeButton.classList.toggle('done', state === 'done');
  $('subscribe-label').textContent = state === 'done' ? '✓ Abonné' : state === 'busy' ? 'Abonnement…' : "S'abonner";
  subscribeButton.hidden = state === 'none';
  $('follow-status').className = '';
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
      followState('none', 'Aucun flux à suivre sur cette page');
    } else {
      // Sur YouTube sans chaîne trouvée dans la page, l'API relira la page pour la trouver
      followUrl = feed.url ?? pageUrl;
      const subscriptions = feed.url ? await listSubscriptions() : [];
      const known = subscriptions.find((s) => s.feed_url === feed.url);
      if (feed.youtube && currentPage && !youtubeThumbnail(currentPage.url)) $('page-kind-label').textContent = 'Chaîne YouTube';
      if (known) followState('done', `« ${known.title} » est suivi · `, favoritesLink('Voir'));
      else followState('ready', feed.youtube ? 'Nouvelles vidéos de cette chaîne' : 'Nouveaux articles de ce site');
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
