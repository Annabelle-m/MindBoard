// Vérifie l'extension dans un vrai Chromium, contre la fausse API (scripts/fake-api.mjs) sur http://localhost:3000.
// B-01 : service worker démarré, pages sans erreur, GET /health sans CORS.
// B-02 : inscription, déconnexion, mauvais mot de passe, email déjà pris, connexion, jeton refusé → formulaires.
// B-03 : injection du script d'extraction dans une vraie page (tests/fixtures/article.html servie sur le port 8081).
// B-04 : popup « Enregistrer » sur cette page : type modifié, catégorie, « Enregistré », puis « Déjà enregistrée ».
// Usage : npm run check:chrome (la première fois : npx playwright install chromium).
// Avec la vraie API déjà lancée sur le port 3000 : MINDBOARD_REAL_API=1 npm run check:chrome
// Captures du popup (contrôle visuel) : MINDBOARD_SCREENSHOTS=<dossier> npm run check:chrome
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createFakeApi } from './fake-api.mjs';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const realApi = process.env.MINDBOARD_REAL_API === '1';
const shots = process.env.MINDBOARD_SCREENSHOTS;
const shot = async (tab, name) => {
  if (!shots) return;
  await tab.setViewportSize({ width: 360, height: 520 });
  await tab.screenshot({ path: join(shots, `${name}.png`) });
};
const server = realApi ? null : createFakeApi();
if (server) await new Promise((ok) => server.listen(3000, '127.0.0.1', ok));
console.log(realApi ? 'API : vraie API sur http://localhost:3000' : 'API : fausse API (scripts/fake-api.mjs)');
// Email unique : la vraie API garde les comptes d'un essai à l'autre.
const email = `ana.${Date.now()}@exemple.fr`;
const fixtures = join(dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'fixtures');
const pages = createServer((req, res) => {
  if (req.url.endsWith('.pdf')) {
    res.writeHead(200, { 'Content-Type': 'application/pdf' });
    return res.end('%PDF-1.4\n%%EOF\n');
  }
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

async function open(id, page, query = '') {
  const tab = await context.newPage();
  tab.on('pageerror', (e) => errors.push(`${page}: ${e.message}`));
  // Les 401/409 attendus apparaissent comme erreurs réseau dans la console : on ne garde que les autres.
  tab.on('console', (m) => m.type() === 'error' && !/status of 40[019]/.test(m.text()) && errors.push(`${page}: ${m.text()}`));
  await tab.goto(`chrome-extension://${id}/${page}.html${query}`);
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
  await shot(popup, 'popup-connexion');
  check('B-02 CA-9 popup sans jeton : formulaire de connexion seul', await popup.isVisible('#login-form')
    && !(await popup.isVisible('#register-form')) && !(await popup.isVisible('#main-view')));

  // Inscription puis connexion automatique.
  await popup.click('#show-register');
  await popup.fill('#register-first-name', 'Ana');
  await popup.fill('#register-last-name', 'Martin');
  await popup.fill('#register-email', email.replace('ana', 'Ana'));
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
  await popup.fill('#register-email', email);
  await popup.fill('#register-password', 'au-moins-8');
  await popup.click('#register-form button[type=submit]');
  check('B-02 CA-11 409 → message dédié', await statusIs(popup, 'Un compte existe déjà avec cet email'));

  await popup.click('#show-login');
  await popup.fill('#login-email', email);
  await popup.fill('#login-password', 'mauvais-mdp');
  await popup.click('#login-form button[type=submit]');
  check('B-02 CA-11 401 → message dédié', await statusIs(popup, 'Email ou mot de passe incorrect'));

  await popup.fill('#login-password', 'au-moins-8');
  await popup.click('#login-form button[type=submit]');
  await popup.waitForSelector('#main-view:not([hidden])', { timeout: 5000 });
  check('B-02 CA-9 connexion → actions de la page', await popup.isVisible('#logout'));

  // B-04 : enregistrer la page article depuis le popup (onglet visé par ?tabId=…).
  const category = await popup.evaluate(async () => {
    const { token } = await chrome.storage.local.get('token');
    const res = await fetch('http://localhost:3000/categories', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: `Bases de données ${Date.now()}` }),
    });
    return (await res.json()).category;
  });
  const articleTab = await context.newPage();
  await articleTab.goto('http://localhost:8081/2026/index-postgresql#intro');
  const tabId = await popup.evaluate(async () => (await chrome.tabs.query({ url: 'http://localhost/*' })).find((t) => t.url.includes(':8081/'))?.id);
  const save = await open(id, 'popup', `?tabId=${tabId}`);
  await save.waitForSelector('#page-form:not([hidden])', { timeout: 5000 });
  check('B-04 popup : titre et type détectés', (await save.textContent('#page-title')) === 'Comprendre les index PostgreSQL'
    && (await save.inputValue('#page-kind')) === 'article' && (await save.textContent('#page-domain')) === 'localhost');
  check('B-04 popup : catégories proposées', (await save.locator('#page-category option').allTextContents()).includes(category.name));
  await shot(save, 'popup-enregistrer');
  await save.selectOption('#page-kind', 'documentation');
  await save.selectOption('#page-category', String(category.id));
  await save.click('#save');
  await save.waitForSelector('#save-result:not([hidden])', { timeout: 5000 });
  await shot(save, 'popup-enregistre');
  const cardId = Number(await save.getAttribute('#open-card', 'data-card'));
  check('B-04 popup CA-2 : « Enregistré » avec lien vers la carte', (await save.textContent('#save-message')) === 'Enregistré' && cardId > 0);
  const saved = await save.evaluate(async (cid) => {
    const { token } = await chrome.storage.local.get('token');
    return (await (await fetch(`http://localhost:3000/cards/${cid}`, { headers: { Authorization: `Bearer ${token}` } })).json()).card;
  }, cardId);
  check('B-04 carte en base : URL sans fragment, type choisi, catégorie, contenu extrait',
    saved.url === 'http://localhost:8081/2026/index-postgresql' && saved.kind === 'documentation'
    && saved.category_id === category.id && saved.content.includes('Un index B-tree accélère'));

  const again = await open(id, 'popup', `?tabId=${tabId}`);
  await again.waitForSelector('#page-form:not([hidden])', { timeout: 5000 });
  await again.click('#save');
  await again.waitForSelector('#save-result:not([hidden])', { timeout: 5000 });
  check('B-04 popup CA-3 : « Déjà enregistrée » avec la carte existante',
    (await again.textContent('#save-message')) === 'Déjà enregistrée' && Number(await again.getAttribute('#open-card', 'data-card')) === cardId);

  // Un PDF servi en local : URL lisible par l'extension, mais refusée avant toute injection.
  const pdf = await context.newPage();
  await pdf.goto('http://localhost:8081/rapport.pdf');
  const blankId = await popup.evaluate(async () => (await chrome.tabs.query({ url: 'http://localhost/*' })).find((t) => t.url.endsWith('.pdf'))?.id);
  const unsupported = await open(id, 'popup', `?tabId=${blankId}`);
  check('B-04 popup CA-4 : page non prise en charge', await statusIs(unsupported, "Page non prise en charge : impossible d'en lire le contenu.")
    && !(await unsupported.isVisible('#page-form')));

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
  server?.close();
  pages.close();
}
process.exit(failed ? 1 : 0);
