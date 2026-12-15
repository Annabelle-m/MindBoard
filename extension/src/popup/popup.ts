// Popup : formulaires de connexion et d'inscription sans jeton (B-02), actions de la page avec jeton.
// L'enregistrement de la page arrive en B-04.
import { api } from '../lib/api';
import { authErrorMessage, login, logout, register, type User } from '../lib/auth';
import { getToken, onTokenChange } from '../lib/storage';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const loginView = $('login-view');
const mainView = $('main-view');
const loginForm = $<HTMLFormElement>('login-form');
const registerForm = $<HTMLFormElement>('register-form');
const welcome = $('welcome');
const status = $('status');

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
    welcome.textContent = '';
    return;
  }
  // Vérifie le jeton : un 401 l'efface et onTokenChange ramène aux formulaires (auth CA-10).
  try {
    showUser((await api<{ user: User }>('/me')).user);
  } catch (e) {
    say(authErrorMessage(e));
  }
}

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
