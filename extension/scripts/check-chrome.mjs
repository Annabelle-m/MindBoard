// Vérifie l'extension dans un vrai Chromium, contre la fausse API (scripts/fake-api.mjs) sur http://localhost:3000.
// B-01 : service worker démarré, pages sans erreur, GET /health sans CORS.
// B-02 : inscription, déconnexion, mauvais mot de passe, email déjà pris, connexion, jeton refusé → formulaires.
// B-03 : injection du script d'extraction dans une vraie page (tests/fixtures/article.html servie sur le port 8081).
// Usage : npm run check:chrome (la première fois : npx playwright install chromium).
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createFakeApi } from './fake-api.mjs';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const server = createFakeApi();
await new Promise((ok) => server.listen(3000, '127.0.0.1', ok));
const fixtures = join(dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'fixtures');
const pages = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(readFileSync(join(fixtures, 'article.html')));
});
await new Promise((ok) => pages.listen(8081, '127.0.0.1', ok));

const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'mindboard-')), {
  channel: 'chromium', // nouveau mode headless : seul à charger les extensions
  args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
});
const errors = [];
let failed = false;
const check = (label, ok) => { console.log(`${ok ? 'OK ' : 'ÉCHEC'} ${label}`); failed ||= !ok; };

async function open(id, page) {
  const tab = await context.newPage();
  tab.on('pageerror', (e) => errors.push(`${page}: ${e.message}`));
  // Les 401/409 attendus apparaissent comme erreurs réseau dans la console : on ne garde que les autres.
  tab.on('console', (m) => m.type() === 'error' && !/status of 40[019]/.test(m.text()) && errors.push(`${page}: ${m.text()}`));
  await tab.goto(`chrome-extension://${id}/${page}.html`);
  await tab.waitForLoadState('load');
  return tab;
}

const statusIs = (tab, text) =>
  tab.waitForFunction((t) => document.getElementById('status')?.textContent === t, text, { timeout: 5000 })
    .then(() => true, () => false);

try {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 10_000 }));
  const id = new URL(worker.url()).host;
  check(`B-01 service worker démarré (${worker.url()})`, worker.url().endsWith('/background.js'));

  const options = await open(id, 'options');
  check('B-01 options : URL par défaut', (await options.inputValue('#api-url')) === 'http://localhost:3000');
  await options.click('#test-api');
  check('B-01 options : GET /health via http://localhost:3000', await statusIs(options, 'API joignable.'));

  const whiteboard = await open(id, 'whiteboard');
  check('B-01 whiteboard sans jeton : message de connexion', await whiteboard.isVisible('#logged-out'));

  const popup = await open(id, 'popup');
  check('B-02 CA-9 popup sans jeton : formulaire de connexion seul', await popup.isVisible('#login-form') && !(await popup.isVisible('#main-view')));

  // Inscription puis connexion automatique.
  await popup.click('#show-register');
  await popup.fill('#register-first-name', 'Ana');
  await popup.fill('#register-last-name', 'Martin');
  await popup.fill('#register-email', 'Ana@Exemple.fr');
  await popup.fill('#register-password', 'au-moins-8');
  await popup.click('#register-form button[type=submit]');
  await popup.waitForSelector('#main-view:not([hidden])', { timeout: 5000 });
  check('B-02 CA-9 inscription → connecté', (await popup.textContent('#welcome')) === 'Connecté en tant que Ana Martin');
  await whiteboard.waitForSelector('#board:not([hidden])', { timeout: 5000 }).catch(() => {});
  check('B-02 le whiteboard ouvert passe à l\'état connecté', await whiteboard.isVisible('#board'));

  await popup.click('#logout');
  await popup.waitForSelector('#login-view:not([hidden])', { timeout: 5000 });
  check('B-02 déconnexion → formulaires', !(await popup.isVisible('#main-view')));

  // Email déjà pris, avec une autre casse.
  await popup.click('#show-register');
  await popup.fill('#register-first-name', 'Ana');
  await popup.fill('#register-last-name', 'Martin');
  await popup.fill('#register-email', 'ana@exemple.fr');
  await popup.fill('#register-password', 'au-moins-8');
  await popup.click('#register-form button[type=submit]');
  check('B-02 CA-11 409 → message dédié', await statusIs(popup, 'Un compte existe déjà avec cet email'));

  await popup.click('#show-login');
  await popup.fill('#login-email', 'ana@exemple.fr');
  await popup.fill('#login-password', 'mauvais-mdp');
  await popup.click('#login-form button[type=submit]');
  check('B-02 CA-11 401 → message dédié', await statusIs(popup, 'Email ou mot de passe incorrect'));

  await popup.fill('#login-password', 'au-moins-8');
  await popup.click('#login-form button[type=submit]');
  await popup.waitForSelector('#main-view:not([hidden])', { timeout: 5000 });
  check('B-02 CA-9 connexion → actions de la page', await popup.isVisible('#logout'));

  // Jeton refusé par l'API (expiré, révoqué…) : le prochain appel efface le jeton.
  await popup.evaluate(() => chrome.storage.local.set({ token: 'factice-999' }));
  const reopened = await open(id, 'popup');
  await reopened.waitForSelector('#login-view:not([hidden])', { timeout: 5000 }).catch(() => {});
  const token = await reopened.evaluate(() => chrome.storage.local.get('token'));
  check('B-02 CA-10 401 sur /me → jeton effacé, formulaires', (await reopened.isVisible('#login-form')) && !('token' in token));

  // B-03 : mêmes appels que src/lib/extract-tab.ts, depuis une page de l'extension.
  const article = await context.newPage();
  await article.goto('http://localhost:8081/2026/index-postgresql');
  const before = await article.evaluate(() => document.documentElement.outerHTML);
  const extracted = await options.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'http://localhost/*' });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['extract-page.js'] });
    const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => globalThis.__mindboardExtract() });
    return r.result;
  });
  check('B-03 injection : article extrait dans une vraie page',
    extracted?.ok && extracted.page.kind === 'article' && extracted.page.title === 'Comprendre les index PostgreSQL'
    && extracted.page.content.includes('Un index B-tree accélère') && !extracted.page.content.includes('Accueil du blog'));
  check('B-03 injection : la page n\'est pas modifiée', before === (await article.evaluate(() => document.documentElement.outerHTML)));
  const globals = await article.evaluate(() => typeof window.__mindboardExtract);
  check('B-03 injection : rien n\'est exposé au script de la page (monde isolé)', globals === 'undefined');

  check(`aucune erreur dans les pages${errors.length ? ` : ${errors.join(' | ')}` : ''}`, errors.length === 0);
} finally {
  await context.close();
  server.close();
  pages.close();
}
process.exit(failed ? 1 : 0);
