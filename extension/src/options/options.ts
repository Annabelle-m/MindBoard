// Options : URL de l'API. Une URL autre que localhost demande l'autorisation d'accès à cet hôte
// (optional_host_permissions).
// B-11 : clés LLM personnelles (spec docs/specs/cle-api.md, CA-7 et CA-16) : ajouter, choisir celle qui sert ou le service gratuit, supprimer.
// Le champ de la clé est vidé après chaque envoi ; la clé n'est jamais conservée dans l'extension.
import { report } from '../lib/toast';
import { askDelete } from '../lib/confirm';
import { api, ApiError } from '../lib/api';
import type { User } from '../lib/auth';
import { el } from '../lib/dom';
import { formatDate } from '../lib/generations';
import { icon } from '../lib/icons';
import { addLlmKey, deleteLlmKey, listLlmKeys, llmKeyErrorMessage, maskedKey, setLlmKeyActive, type LlmKey } from '../lib/llm-key';
import { mountPasswordToggles } from '../lib/password-field';
import { mountShell } from '../lib/shell';
import { currentTheme, setTheme, THEME_KEY } from '../lib/theme';
import { showCategories } from './categories';
import { showLanguage } from './language';
import { showPreferences } from './preferences';
import { getApiUrl, getToken, normalizeApiUrl, onTokenChange, originPattern, setApiUrl, InvalidApiUrlError } from '../lib/storage';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
mountPasswordToggles();
const form = $<HTMLFormElement>('api-form');
const input = $<HTMLInputElement>('api-url');
const status = $('status');
const testButton = $<HTMLButtonElement>('test-api');

function say(message: string, kind: 'ok' | 'error'): void {
  report(status, message, kind);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  let url: string;
  try {
    url = normalizeApiUrl(input.value);
  } catch (e) {
    say((e as InvalidApiUrlError).message, 'error');
    return;
  }
  // Firefox n'accepte permissions.request() que directement dans le geste de l'utilisateur : avant tout await.
  const granted = await chrome.permissions.request({ origins: [originPattern(url)] });
  if (!granted) {
    say("Accès refusé : l'extension ne pourra pas joindre cette API.", 'error');
    return;
  }
  input.value = await setApiUrl(url);
  say('URL enregistrée.', 'ok');
  void showServer();
  void renderLlm(await getToken()); // autre API : autre compte, autre clé
});

// --- Mode clair ou sombre (interface CA-33) ---
const darkSwitch = $<HTMLInputElement>('theme-dark');
const showTheme = () => { darkSwitch.checked = currentTheme() === 'dark'; };
showTheme();
darkSwitch.addEventListener('change', () => setTheme(darkSwitch.checked ? 'dark' : 'light'));
addEventListener('storage', (event) => { if (event.key === THEME_KEY) showTheme(); }); // changé dans un autre onglet

// --- Serveur, pour les administrateurs seulement (interface CA-34) ---
// Serveur injoignable : le rôle ne peut plus être vérifié. L'encart reste alors visible si le dernier compte vu ici était admin,
// pour qu'une adresse mal saisie reste corrigeable. Ce n'est qu'un affichage : il ne donne aucun droit.
const LAST_ADMIN_KEY = 'last-account-admin';
const serverSection = $('server-section');

function showServerSection(user: User | null): void {
  serverSection.hidden = !user?.is_admin;
  if (user) localStorage.setItem(LAST_ADMIN_KEY, String(user.is_admin));
}

/** État du serveur, visible sans rien ouvrir. S'il ne répond pas, l'adresse à corriger se déplie (CA-25). */
async function showServer(): Promise<void> {
  $('server-url').textContent = await getApiUrl();
  let reachable = true;
  try {
    await api('/health', { auth: false });
  } catch {
    reachable = false;
  }
  $('server-state').textContent = reachable ? 'Connecté' : 'Injoignable';
  $('server-dot').className = `server-dot ${reachable ? 'on' : 'off'}`;
  if (reachable) return;
  $<HTMLDetailsElement>('api-details').open = true;
  if (localStorage.getItem(LAST_ADMIN_KEY) === 'true') serverSection.hidden = false;
}

testButton.addEventListener('click', async () => {
  void showServer();
  try {
    await api('/health', { auth: false });
    say('API joignable.', 'ok');
  } catch (e) {
    say(e instanceof ApiError ? `L'API répond, mais : ${e.message}` : (e as Error).message, 'error');
  }
});

// --- Clé LLM (B-11) ---
const llmForm = $<HTMLFormElement>('llm-form');
const llmUrl = $<HTMLInputElement>('llm-url');
const llmModel = $<HTMLInputElement>('llm-model');
const llmKey = $<HTMLInputElement>('llm-api-key');
const llmSave = $<HTMLButtonElement>('llm-save');
const llmChoices = $('llm-choices');
const llmStatus = $('llm-status');

function sayLlm(message = '', kind: 'ok' | 'error' | 'muted' = 'error'): void {
  report(llmStatus, message, kind);
}

/** Clés affichées, pour revenir à l'ancien choix si l'API refuse le nouveau (CA-16). */
let llmKeys: LlmKey[] = [];

function setBusy(busy: boolean): void {
  llmSave.disabled = busy;
  for (const control of llmChoices.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, button')) control.disabled = busy;
}

function keyRow(key: LlmKey): HTMLElement {
  const radio = el('input');
  Object.assign(radio, { type: 'radio', name: 'llm', value: String(key.id) });
  const choice = el('label', 'choice', radio, el('span', 'choice-icon', icon('key')),
    el('span', 'choice-text', el('strong', '', key.model), el('span', '', `${new URL(key.base_url).hostname} · ${maskedKey(key.key_last4)}`)),
    el('span', 'choice-state'));
  choice.title = `${key.base_url}, ajoutée le ${formatDate(key.updated_at)}`;
  const remove = el('button', 'choice-delete', icon('trash'));
  remove.type = 'button';
  remove.title = 'Supprimer cette clé';
  remove.setAttribute('aria-label', `Supprimer la clé ${key.model} ${maskedKey(key.key_last4)}`);
  remove.addEventListener('click', async () => {
    if (await askDelete('Supprimer cette clé ?', 'Pour ne plus l\'utiliser sans la perdre, choisissez plutôt le service gratuit.')) void change(() => deleteLlmKey(key.id), 'Clé supprimée.');
  });
  return el('div', 'choice-row own-key', choice, remove);
}

/** Service gratuit et clés dans un seul choix (CA-16). */
function showKeys(keys: LlmKey[]): void {
  llmKeys = keys;
  llmChoices.querySelectorAll('.own-key').forEach((row) => row.remove());
  llmChoices.append(...keys.map(keyRow));
  const used = String(keys.find((key) => key.active)?.id ?? 'free');
  for (const radio of llmChoices.querySelectorAll<HTMLInputElement>('input')) {
    radio.checked = radio.value === used;
    const choice = radio.closest('.choice')!;
    choice.classList.toggle('active', radio.checked);
    choice.querySelector('.choice-state')!.textContent = radio.checked ? 'Utilisé' : '';
  }
  $('llm-hint').textContent = keys.length ? 'Les autres restent enregistrées.' : 'Pour utiliser votre compte chez un fournisseur.';
}

/** Change les clés, puis réaffiche ce que l'API a vraiment enregistré. Rend false en cas d'erreur. */
async function change(request: () => Promise<unknown>, done: string): Promise<boolean> {
  setBusy(true);
  try {
    await request();
    showKeys(await listLlmKeys());
    sayLlm(done, 'ok');
    return true;
  } catch (e) {
    showKeys(llmKeys);
    sayLlm(llmKeyErrorMessage(e));
    return false;
  } finally {
    setBusy(false);
  }
}

llmChoices.addEventListener('change', async (event) => {
  const { value } = event.target as HTMLInputElement;
  const active = llmKeys.find((key) => key.active);
  if (value !== 'free') await change(() => setLlmKeyActive(Number(value), true), 'Votre clé est utilisée.');
  else if (active) await change(() => setLlmKeyActive(active.id, false), 'Service gratuit utilisé. Vos clés restent enregistrées.');
  llmChoices.querySelector<HTMLInputElement>('input:checked')?.focus(); // la liste vient d'être refaite
});

async function renderLlm(token: string | null): Promise<void> {
  $('llm-logged-out').hidden = token !== null;
  $('llm-panel').hidden = token === null;
  llmKey.value = '';
  sayLlm();
  $('llm-details').hidden = false;
  if (token === null) return;
  try {
    showKeys(await listLlmKeys());
  } catch (e) {
    showKeys([]); // sans réponse sur les clés, c'est le service gratuit qui écrit (CA-16)
    if (e instanceof ApiError && e.status === 404) {
      $('llm-details').hidden = true;
      sayLlm('La clé personnelle n\'est pas disponible sur ce serveur.', 'muted');
    } else sayLlm(llmKeyErrorMessage(e));
  }
}

llmForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const apiKey = llmKey.value;
  llmKey.value = ''; // vidé dès l'envoi, que l'API accepte ou non (CA-7)
  if (!await change(() => addLlmKey({ base_url: llmUrl.value, model: llmModel.value, api_key: apiKey }), 'Clé enregistrée et utilisée.')) return;
  llmForm.reset();
  $<HTMLDetailsElement>('llm-details').open = false;
});

const shell = mountShell((user) => {
  showServerSection(user);
  void showCategories(user !== null);
  for (const id of ['interests', 'language']) $(id).hidden = user === null;
  if (!user) return;
  // Lien d'une autre page : ces encarts étaient masqués au chargement, le navigateur n'a pas pu y descendre
  void Promise.all([showPreferences(), showLanguage()]).then(() => {
    if (['#interests', '#language'].includes(location.hash)) $(location.hash.slice(1)).scrollIntoView();
  });
}); // la navigation s'affiche sans attendre le serveur
onTokenChange((token) => void renderLlm(token));
input.value = await getApiUrl();
await renderLlm(await getToken());
await shell;
await showServer();
