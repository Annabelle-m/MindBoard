// Popup : formulaires de connexion et d'inscription sans jeton (B-02) ;
// avec jeton, enregistrement de la page courante (B-04), « Résumer » et « Cours » (B-08).
import { api } from '../lib/api';
import { authErrorMessage, login, logout, register, type User } from '../lib/auth';
import { UnsupportedPageError, type Extracted, type Kind } from '../lib/page-support';
import { extractTab } from '../lib/extract-tab';
import type { GenerateRequest, GenerateResponse, GenerationKind } from '../lib/generate';
import { kindLabel } from '../lib/board';
import { fillIcons, icon } from '../lib/icons';
import { KIND_ICONS } from '../lib/article-row';
import { mountPasswordToggles } from '../lib/password-field';
import { cardLink, listCategories, saveCard, saveErrorMessage, type SaveResult } from '../lib/save-card';
import { getToken, onTokenChange } from '../lib/storage';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
mountPasswordToggles();
const loginView = $('login-view');
const mainView = $('main-view');
const loginForm = $<HTMLFormElement>('login-form');
const registerForm = $<HTMLFormElement>('register-form');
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
    loginForm.hidden = false;
    registerForm.hidden = true;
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
  saveBlock.hidden = false;
  details.open = false;
  details.classList.remove('saved');
  unsupportedHelp.hidden = true;
  loading.hidden = false;
  try {
    const tab = await targetTab();
    const [page, categories] = await Promise.all([extractTab(tab ?? {}), listCategories()]);
    currentPage = page;
    $('page-title').textContent = page.title; // textContent : la page n'est pas fiable (popup CA-8)
    $('page-domain').textContent = new URL(page.url).hostname;
    kindSelect.value = page.kind;
    showKind();
    categorySelect.length = 1; // garde « Sans catégorie »
    for (const c of categories) categorySelect.add(new Option(c.name, String(c.id)));
    saveButton.disabled = false;
    pageForm.hidden = false;
    await showPendingGeneration(page.url);
  } catch (e) {
    // Page non prise en charge : rien n'est cassé, on l'annonce comme une information, avec la marche à suivre.
    const unsupported = e instanceof UnsupportedPageError;
    say(saveErrorMessage(e), unsupported ? 'muted' : 'error');
    unsupportedHelp.hidden = !unsupported;
  } finally {
    loading.hidden = true;
  }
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
    if (!currentPage || button.disabled) return; // un deuxième clic n'envoie rien
    const kind = button.dataset.kind as GenerationKind;
    setGenerating(kind);
    say();
    const request: GenerateRequest = {
      page: currentPage,
      kind,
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
  // Type et catégorie ne servent plus : le panneau ne montre que « Résumer » et « Cours » (popup CA-10).
  details.classList.add('saved');
  details.open = true;
  saveResult.hidden = false;
}

pageForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!currentPage || saveButton.disabled) return;
  saveButton.disabled = true; // un deuxième clic n'envoie rien
  say();
  try {
    const categoryId = categorySelect.value ? Number(categorySelect.value) : null;
    showResult(await saveCard(currentPage, { kind: kindSelect.value as Kind, categoryId }));
  } catch (e) {
    say(saveErrorMessage(e));
    saveButton.disabled = false;
  }
});

$('open-card').addEventListener('click', async (event) => {
  event.preventDefault();
  const id = Number((event.currentTarget as HTMLElement).dataset.card);
  await chrome.tabs.create({ url: chrome.runtime.getURL(cardLink(id)) });
  window.close();
});

/** Désactive le formulaire pendant l'appel : un double clic n'envoie rien de plus. */
async function submit(form: HTMLFormElement, action: (data: FormData) => Promise<User>): Promise<void> {
  const buttons = form.querySelectorAll('button');
  buttons.forEach((b) => (b.disabled = true));
  say();
  try {
    showUser(await action(new FormData(form)));
    form.reset();
  } catch (e) {
    say(authErrorMessage(e));
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}

const text = (data: FormData, name: string) => String(data.get(name) ?? '');

loginForm.addEventListener('submit', (event) => {
  event.preventDefault();
  void submit(loginForm, (d) => login(text(d, 'email'), text(d, 'password')));
});

registerForm.addEventListener('submit', (event) => {
  event.preventDefault();
  void submit(registerForm, (d) =>
    register({
      first_name: text(d, 'first_name'),
      last_name: text(d, 'last_name'),
      email: text(d, 'email'),
      password: text(d, 'password'),
    }),
  );
});

function toggleForms(showRegister: boolean): void {
  registerForm.hidden = !showRegister;
  loginForm.hidden = showRegister;
  say();
}
$('show-register').addEventListener('click', (e) => { e.preventDefault(); toggleForms(true); });
$('show-login').addEventListener('click', (e) => { e.preventDefault(); toggleForms(false); });

$('logout').addEventListener('click', () => void logout());

for (const [button, page] of [['open-home', 'home.html'], ['open-library', 'library.html'], ['open-whiteboard', 'whiteboard.html']]) {
  $(button).addEventListener('click', async () => {
    await chrome.tabs.create({ url: chrome.runtime.getURL(page) });
    window.close();
  });
}
for (const link of document.querySelectorAll('.open-options')) {
  link.addEventListener('click', (e) => { e.preventDefault(); void chrome.runtime.openOptionsPage(); });
}

fillIcons();
onTokenChange((token) => void render(token));
await render(await getToken());
