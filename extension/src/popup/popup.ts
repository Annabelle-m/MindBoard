// Popup : formulaires de connexion et d'inscription sans jeton (B-02) ;
// avec jeton, enregistrement de la page courante (B-04).
import { api } from '../lib/api';
import { authErrorMessage, login, logout, register, type User } from '../lib/auth';
import type { Extracted, Kind } from '../lib/page-support';
import { extractTab } from '../lib/extract-tab';
import { cardLink, listCategories, saveCard, saveErrorMessage, type SaveResult } from '../lib/save-card';
import { getToken, onTokenChange } from '../lib/storage';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const loginView = $('login-view');
const mainView = $('main-view');
const loginForm = $<HTMLFormElement>('login-form');
const registerForm = $<HTMLFormElement>('register-form');
const welcome = $('welcome');
const status = $('status');
const pageForm = $<HTMLFormElement>('page-form');
const kindSelect = $<HTMLSelectElement>('page-kind');
const categorySelect = $<HTMLSelectElement>('page-category');
const saveButton = $<HTMLButtonElement>('save');
const saveResult = $('save-result');
let currentPage: Extracted | null = null;

function say(message = '', kind: 'ok' | 'error' = 'error'): void {
  status.textContent = message; // textContent : jamais de HTML venant de l'API (popup CA-8)
  status.className = kind;
}

function showUser(user: User): void {
  welcome.textContent = `Connecté en tant que ${user.first_name} ${user.last_name}`;
}

async function render(token: string | null): Promise<void> {
  loginView.hidden = token !== null;
  mainView.hidden = token === null;
  if (token === null) {
    // Retour aux formulaires : toujours sur la connexion, même après une inscription.
    loginForm.hidden = false;
    registerForm.hidden = true;
    welcome.textContent = '';
    pageForm.hidden = true;
    saveResult.hidden = true;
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

/** Extrait la page et charge les catégories ; en cas d'échec, seul le message s'affiche (CA-4). */
async function loadPage(): Promise<void> {
  pageForm.hidden = true;
  saveResult.hidden = true;
  try {
    const tab = await targetTab();
    const [page, categories] = await Promise.all([extractTab(tab ?? {}), listCategories()]);
    currentPage = page;
    $('page-title').textContent = page.title; // textContent : la page n'est pas fiable (popup CA-8)
    $('page-domain').textContent = new URL(page.url).hostname;
    kindSelect.value = page.kind;
    categorySelect.length = 1; // garde « Sans catégorie »
    for (const c of categories) categorySelect.add(new Option(c.name, String(c.id)));
    saveButton.disabled = false;
    pageForm.hidden = false;
  } catch (e) {
    say(saveErrorMessage(e));
  }
}

function showResult(result: SaveResult): void {
  $('save-message').textContent = result.status === 'saved' ? 'Enregistré' : 'Déjà enregistrée';
  $<HTMLAnchorElement>('open-card').dataset.card = String(result.cardId);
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
    pageForm.hidden = true;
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

$('open-whiteboard').addEventListener('click', async () => {
  await chrome.tabs.create({ url: chrome.runtime.getURL('whiteboard.html') });
  window.close();
});
for (const link of document.querySelectorAll('.open-options')) {
  link.addEventListener('click', (e) => { e.preventDefault(); void chrome.runtime.openOptionsPage(); });
}

onTokenChange((token) => void render(token));
await render(await getToken());
