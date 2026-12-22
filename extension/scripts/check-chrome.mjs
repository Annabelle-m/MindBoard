// Vérifie l'extension dans un vrai Chromium, contre la fausse API (scripts/fake-api.mjs) sur http://localhost:3000.
// B-01 : service worker démarré, pages sans erreur, GET /health sans CORS.
// B-02 : inscription, déconnexion, mauvais mot de passe, email déjà pris, connexion, jeton refusé → formulaires.
// B-03 : injection du script d'extraction dans une vraie page (tests/fixtures/article.html servie sur le port 8081).
// B-04 : popup « Enregistrer » sur cette page : type modifié, catégorie, « Enregistré », puis « Déjà enregistrée ».
// B-05 : whiteboard : cartes à leur position avec titre, domaine, type et couleur ; détail ; suppression ; état vide.
// B-06 : glisser-déposer enregistré et retrouvé après rechargement ; échec de l'API → carte remise en place.
// B-07 : catégories depuis le whiteboard : créer, ranger, filtrer, renommer, recolorer, nom déjà pris, supprimer.
// B-08 : « Résumer » et « Cours » depuis le popup : carte créée ou réutilisée, attente, double clic, 503, onglet ouvert.
// B-09 : vue d'une génération (sources, fournisseur, Markdown assaini) ; résumés et cours d'une carte dans le whiteboard.
// B-10 : whiteboard : plusieurs cartes sélectionnées (Maj+clic), l'ordre de sélection devient l'ordre des sources ; 503.
// B-11 : options : clés LLM ajoutées (••••1234), refusées, activées, désactivées, supprimées ; champ vidé, rien dans chrome.storage.
// B-12 : navigation commune, accueil (fil d'attente, favorites) et bibliothèque (recherche, filtres, suppression).
// Avec la vraie API, lancer aussi le faux LLM (scripts/fake-llm.mjs) et l'API avec GEMINI_BASE_URL=http://127.0.0.1:4010.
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
const shot = async (tab, name, size = { width: 360, height: 520 }) => {
  if (!shots) return;
  await tab.setViewportSize(size);
  await tab.screenshot({ path: join(shots, `${name}.png`) });
};
const server = realApi ? null : createFakeApi();
if (server) await new Promise((ok) => server.listen(3000, '127.0.0.1', ok));
console.log(realApi ? 'API : vraie API sur http://localhost:3000' : 'API : fausse API (scripts/fake-api.mjs)');
// Email unique : la vraie API garde les comptes d'un essai à l'autre.
const email = `ana.${Date.now()}@exemple.fr`;
const fixtures = join(dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'fixtures');
let pixelHits = 0; // image piégée de la réponse du faux LLM : ne doit jamais être chargée (B-09)
const pages = createServer((req, res) => {
  if (req.url.startsWith('/pixel')) pixelHits++;
  if (req.url.startsWith('/llm-indisponible')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end('<html><head><title>Panne simulée</title></head><body><p>LLM indisponible : page de test.</p></body></html>');
  }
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
  // L'API en ligne est rendue injoignable : un contrôle ne doit jamais créer de compte dans la vraie base.
  args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`, '--host-resolver-rules=MAP mindboard-api.vercel.app ~NOTFOUND'],
});
const errors = [];
let failed = false;
const check = (label, ok) => { console.log(`${ok ? 'OK ' : 'ÉCHEC'} ${label}`); failed ||= !ok; };

async function open(id, page, query = '') {
  const tab = await context.newPage();
  tab.on('pageerror', (e) => errors.push(`${page}: ${e.message}`));
  // Les 401, 403, 404, 409 et 503 attendus, et le serveur volontairement injoignable (B-06), apparaissent comme erreurs réseau dans la console : on ne garde que les autres.
  tab.on('console', (m) => m.type() === 'error' && !/status of (40[01349]|503)|ERR_CONNECTION_REFUSED/.test(m.text()) && errors.push(`${page}: ${m.text()}`));
  await tab.goto(`chrome-extension://${id}/${page}.html${query}`);
  await tab.waitForLoadState('load');
  return tab;
}

/** Appel direct à l'API depuis une page de l'extension, avec le jeton stocké. */
const apiCall = (tab, method, path, body) => tab.evaluate(async ([method, path, body]) => {
  const { token } = await chrome.storage.local.get('token');
  const res = await fetch(`http://localhost:3000${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body !== undefined && { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: res.status === 204 ? null : await res.json() };
}, [method, path, body]);

/** Glisse une carte de (dx, dy) pixels à la souris. */
async function drag(tab, cardId, dx, dy) {
  const box = await tab.locator(`.card[data-id="${cardId}"]`).boundingBox();
  const x = box.x + 30;
  const y = box.y + 15;
  await tab.mouse.move(x, y);
  await tab.mouse.down();
  await tab.mouse.move(x + dx / 2, y + dy / 2, { steps: 5 });
  await tab.mouse.move(x + dx, y + dy, { steps: 5 });
  await tab.mouse.up();
}

/** Position et couleur affichées d'une carte du whiteboard. */
const cardBox = (tab, cardId) => tab.$eval(`.card[data-id="${cardId}"]`, (el) => ({
  left: el.style.left, top: el.style.top, color: getComputedStyle(el).borderLeftColor,
  title: el.querySelector('.card-title').textContent, meta: el.querySelector('.card-meta').textContent,
}));

const statusIs = (tab, text, timeout = 5000) =>
  tab.waitForFunction((t) => document.getElementById('status')?.textContent === t, text, { timeout })
    .then(() => true, () => false);

try {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 10_000 }));
  const id = new URL(worker.url()).host;
  check(`B-01 service worker démarré (${worker.url()})`, worker.url().endsWith('/background.js'));

  // L'URL par défaut est celle de l'API en ligne (vérifiée par tests/storage.test.ts) : ici, on vise l'API locale.
  await worker.evaluate(() => chrome.storage.local.set({ apiUrl: 'http://localhost:3000' }));

  const options = await open(id, 'options');
  check('B-01 options : URL de l\'API réglée', (await options.inputValue('#api-url')) === 'http://localhost:3000');
  check('CA-34 sans compte : encart « Serveur » masqué', await options.isHidden('#server-section'));

  const whiteboard = await open(id, 'whiteboard');
  check('B-01 whiteboard sans jeton : message de connexion', await whiteboard.isVisible('#logged-out'));

  const popup = await open(id, 'popup');
  await shot(popup, 'popup-connexion');
  check('B-02 CA-9 popup sans jeton : formulaire de connexion seul', await popup.isVisible('#login-form')
    && !(await popup.isVisible('#register-form')) && !(await popup.isVisible('#main-view')));

  check('popup CA-1 : pas d\'accès aux options sur l\'écran de connexion', !(await popup.isVisible('.open-options')));

  // B-13 CA-20 : bouton œil du mot de passe, connexion puis inscription
  const eyeWorks = async (tab, selector) => {
    const type = () => tab.$eval(selector, (e) => e.type);
    const eye = tab.locator(`${selector} ~ .toggle-password`);
    const hiddenFirst = (await type()) === 'password' && (await eye.getAttribute('aria-label')) === 'Afficher le mot de passe';
    await tab.fill(selector, 'visible-1234');
    await eye.click();
    const shown = (await type()) === 'text' && (await tab.inputValue(selector)) === 'visible-1234'
      && (await eye.getAttribute('aria-label')) === 'Masquer le mot de passe' && (await eye.getAttribute('aria-pressed')) === 'true';
    await eye.click();
    const hiddenAgain = (await type()) === 'password' && (await eye.getAttribute('aria-pressed')) === 'false';
    await tab.fill(selector, '');
    return hiddenFirst && shown && hiddenAgain;
  };
  check('B-13 CA-20 popup : œil sur le mot de passe de connexion', await eyeWorks(popup, '#login-password'));
  // Inscription puis connexion automatique.
  await popup.click('#show-register');
  check('B-13 CA-20 popup : œil sur le mot de passe d\'inscription', await eyeWorks(popup, '#register-password'));
  await popup.fill('#register-first-name', 'Ana');
  await popup.fill('#register-last-name', 'Martin');
  await popup.fill('#register-email', email.replace('ana', 'Ana'));
  await popup.fill('#register-password', 'au-moins-8');
  await popup.click('#register-form button[type=submit]');
  // A-11 auth CA-33 : le code de récupération s'affiche, la connexion attend qu'il soit noté
  await popup.waitForSelector('#recovery-panel:not([hidden])', { timeout: 5000 });
  const firstCode = await popup.textContent('#recovery-panel .recovery-code');
  await shot(popup, 'popup-code-recuperation');
  check('A-11 CA-33 inscription → code affiché, pas encore connecté', /^[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/.test(firstCode)
    && !(await popup.isVisible('#main-view')) && !(await popup.isVisible('#login-form')));
  await popup.click('#recovery-panel button.primary');
  await popup.waitForSelector('#main-view:not([hidden])', { timeout: 5000 });
  check('B-02 CA-9 inscription → connecté', (await popup.textContent('#welcome')) === 'Connecté en tant que Ana Martin');
  await whiteboard.waitForSelector('#board:not([hidden])', { timeout: 5000 }).catch(() => {});
  check('B-02 le whiteboard ouvert passe à l\'état connecté', await whiteboard.isVisible('#board'));

  await popup.click('#account summary');

  await popup.click('#logout');
  await popup.waitForSelector('#login-view:not([hidden])', { timeout: 5000 });
  check('B-02 déconnexion → formulaires', !(await popup.isVisible('#main-view')));

  // A-11 auth CA-32, CA-35 : mot de passe oublié, mauvais code puis bon code, et retour au mot de passe d'origine
  const forgot = async (code, password) => {
    await popup.click('#show-forgot');
    await popup.fill('#forgot-email', email);
    await popup.fill('#forgot-code', code);
    await popup.fill('#forgot-password', password);
    await popup.click('#forgot-form button[type=submit]');
  };
  await forgot('AAAA-BBBB-CCCC-DDDD', 'nouveau-secret');
  check('A-11 CA-35 mauvais code → message dédié', await statusIs(popup, 'Email ou code de récupération incorrect'));
  await shot(popup, 'popup-mot-de-passe-oublie');
  await popup.click('#forgot-back');
  await forgot(firstCode.toLowerCase(), 'nouveau-secret');
  await popup.waitForSelector('#recovery-panel:not([hidden])', { timeout: 5000 });
  const secondCode = await popup.textContent('#recovery-panel .recovery-code');
  await popup.click('#recovery-panel button.primary');
  await popup.waitForSelector('#main-view:not([hidden])', { timeout: 5000 });
  check('A-11 CA-32 bon code → nouveau code, puis connecté', secondCode !== firstCode && await popup.isVisible('#account'));
  await popup.click('#account summary');
  await popup.click('#logout');
  await popup.waitForSelector('#login-view:not([hidden])', { timeout: 5000 });
  await forgot(secondCode, 'au-moins-8'); // la suite se connecte avec le mot de passe d'origine
  await popup.waitForSelector('#recovery-panel:not([hidden])', { timeout: 5000 });
  await popup.click('#recovery-panel button.primary');
  await popup.waitForSelector('#main-view:not([hidden])', { timeout: 5000 });
  await popup.click('#account summary');
  await popup.click('#logout');
  await popup.waitForSelector('#login-view:not([hidden])', { timeout: 5000 });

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
  check('B-02 CA-9 connexion → actions de la page', await popup.isVisible('#account'));
  check('popup : options accessibles une fois connecté', await popup.isVisible('#account'));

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
  check('B-04 popup : catégories proposées', (await save.locator('#page-category .chip').allTextContents()).includes(category.name));
  await shot(save, 'popup-enregistrer');
  check('popup CA-13 : page sans image → icône du type', (await save.$('#page-icon .thumbnail svg')) !== null && (await save.$('#page-icon img')) === null);
  const logoLoaded = (tab) => tab.$eval('.brand img', (img) => img.complete && img.naturalWidth === 128);
  await whiteboard.waitForSelector('#app-nav .brand img', { state: 'attached', timeout: 5000 });
  check('logo MindBoard chargé dans le popup et dans la navigation des pages', (await logoLoaded(save)) && (await logoLoaded(whiteboard)));
  // popup CA-9 : un seul clic, sans rien choisir. La carte est ensuite supprimée pour la suite du parcours.
  check('popup CA-9 : catégorie et type repliés à l\'ouverture, aucune catégorie choisie', !(await save.isVisible('#page-kind')) && !(await save.isVisible('#page-category')) && (await save.$$('#page-category [aria-pressed="true"]')).length === 0);
  check('popup CA-9 : « Résumer » et « Cours » repliés dans le même panneau', !(await save.isVisible('#summarize')) && !(await save.isVisible('#course')));
  const helpState = async () => [await save.isVisible('#help'), await save.getAttribute('#help-toggle', 'aria-expanded')].join();
  const helpStates = [await helpState()];
  await save.click('#help-toggle', { timeout: 5000 });
  helpStates.push(await helpState());
  await shot(save, 'popup-aide');
  await save.click('#help-toggle');
  helpStates.push(await helpState());
  check('popup CA-11 : « ? » affiche puis masque l\'aide au clic', helpStates.join(' ') === 'false,false true,true false,false');
  await save.hover('.popup-header .brand');
  await save.hover('#help-toggle');
  const hovered = await helpState();
  // Le popup prend la hauteur de son contenu : l'aide, posée par-dessus, ne doit pas en sortir.
  check('popup CA-11 : l\'aide tient dans la hauteur du popup', await save.evaluate(() =>
    document.getElementById('help').getBoundingClientRect().bottom <= document.querySelector('#popup-footer').getBoundingClientRect().bottom));
  await save.hover('#help');
  await save.waitForTimeout(400);
  const overHelp = await helpState();
  await save.hover('.popup-header .brand');
  await save.waitForTimeout(400);
  check('popup CA-11 : l\'aide s\'ouvre au survol, reste lisible, puis se referme quand la souris s\'éloigne',
    [hovered, overHelp, await helpState()].join(' ') === 'true,true true,true false,false');
  const quick = await open(id, 'popup', `?tabId=${tabId}`);
  await quick.waitForSelector('#page-form:not([hidden])', { timeout: 5000 });
  await quick.click('#save');
  await quick.waitForSelector('#save-result:not([hidden])', { timeout: 5000 });
  const quickId = Number(await quick.getAttribute('#open-card', 'data-card'));
  const quickCard = (await apiCall(popup, 'GET', `/cards/${quickId}`)).body.card;
  check('popup CA-9 : un clic enregistre le lien, type détecté et sans catégorie',
    quickCard.url === 'http://localhost:8081/2026/index-postgresql' && quickCard.kind === 'article' && quickCard.category_id === null);
  check('popup CA-10 : après l\'enregistrement, confirmation et lien vers la bibliothèque ; type, catégorie et génération disparaissent',
    (await quick.isVisible('#open-card')) && (await Promise.all(['#save', '#page-details', '#page-kind', '#summarize', '#course'].map((s) => quick.isVisible(s)))).every((v) => !v));
  const [found] = await Promise.all([context.waitForEvent('page'), quick.click('#open-card')]);
  await found.waitForSelector('#queue .article-row.found', { timeout: 5000 });
  check('popup CA-10 : après l\'enregistrement, le lien ouvre le fil d\'attente sur l\'article, visible et mis en évidence', found.url().endsWith(`home.html?card=${quickId}`)
    && (await found.getAttribute('.article-row.found', 'data-id')) === String(quickId)
    && (await found.$eval('.article-row.found', (r) => { const b = r.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; })));
  await found.close();
  await apiCall(popup, 'DELETE', `/cards/${quickId}`);
  await save.click('#page-details summary');
  check('popup CA-9 : le panneau déplié montre type, « Résumé » et « Cours »',
    (await Promise.all(['#page-kind', '#page-category', '#summarize', '#course'].map((s) => save.isVisible(s)))).every(Boolean));
  await shot(save, 'popup-choix');
  const popupHeight = await save.evaluate(() => document.body.getBoundingClientRect().height);
  check(`popup CA-12 : panneau déroulé, le popup tient en 550 px (${Math.round(popupHeight)} px)`, popupHeight <= 550);
  const previousSize = save.viewportSize();
  await save.setViewportSize({ width: 370, height: Math.round(Math.min(popupHeight, 550)) });
  await save.click('#summarize');
  const dialog = await save.$eval('.level-dialog', (d) => ({ hidden: d.scrollHeight - d.clientHeight, height: Math.round(d.getBoundingClientRect().height) }));
  await shot(save, 'popup-niveau');
  check(`popup CA-12 : la fenêtre du résumé s'affiche en entier (${dialog.height} px)`, dialog.hidden <= 0 && dialog.height <= 450);
  await save.click('.level-cancel');
  await save.setViewportSize(previousSize);
  await save.selectOption('#page-kind', 'documentation');
  await save.click(`#page-category [data-id="${category.id}"]`);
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
  check('B-04 popup CA-4 : page non prise en charge → consigne affichée, message neutre et non en erreur',
    (await unsupported.isVisible('#unsupported-help')) && (await unsupported.getAttribute('#status', 'class')) === 'muted');
  await shot(unsupported, 'popup-non-pris-en-charge');
  check('B-04 popup CA-4 : pas de consigne sur une page prise en charge', !(await again.isVisible('#unsupported-help')));
  const { token: beforeFollow } = await popup.evaluate(() => chrome.storage.local.get('token'));
  await unsupported.click('#account summary');
  await unsupported.click('#logout');
  await unsupported.waitForSelector('#login-view:not([hidden])', { timeout: 5000 });
  check('auth CA-24 popup : déconnexion → formulaire de connexion, sans l\'ancien message', (await unsupported.isVisible('#login-form'))
    && (await unsupported.textContent('#status')) === '' && !(await unsupported.isVisible('#unsupported-help')));
  await popup.evaluate((t) => chrome.storage.local.set({ token: t }), beforeFollow);
  await popup.waitForSelector('#main-view:not([hidden])', { timeout: 5000 });

  // B-05 : whiteboard.
  const second = (await apiCall(popup, 'POST', '/cards', {
    url: 'https://exemple.fr/deuxieme', title: '<img src=x onerror=alert(1)> Deuxième carte', kind: 'video',
    content: 'Contenu.', pos_x: 400, pos_y: 300,
  })).body.card;
  const wb = await open(id, 'whiteboard');
  await wb.waitForSelector(`.card[data-id="${second.id}"]`, { timeout: 5000 });
  const guideShown = await wb.isVisible('#guide');
  await wb.click('#guide-close');
  await wb.reload();
  await wb.waitForSelector(`.card[data-id="${second.id}"]`, { timeout: 5000 });
  check('whiteboard CA-12 explication ouverte à la première visite, puis refermée pour de bon', guideShown && (await wb.isHidden('#guide')));
  const first = await cardBox(wb, cardId);
  check('B-05 CA-1 carte rangée : titre, domaine, type, couleur de sa catégorie',
    first.title === 'Comprendre les index PostgreSQL' && first.meta === 'localhost · Documentation' && first.color === 'rgb(107, 114, 128)');
  const two = await cardBox(wb, second.id);
  check('B-05 CA-1 carte non rangée à (400, 300), en gris', two.left === '400px' && two.top === '300px' && two.color === 'rgb(156, 163, 175)');
  check('B-05 CA-9 titre venu de la page affiché en texte, sans HTML interprété',
    two.title === '<img src=x onerror=alert(1)> Deuxième carte' && (await wb.$$('.card img')).length === 0);
  check('B-05 état vide caché quand il y a des cartes', !(await wb.isVisible('#empty')));
  await shot(wb, 'whiteboard', { width: 1100, height: 650 });

  // B-06 : déplacement.
  await wb.click(`.card[data-id="${cardId}"]`);
  check('B-06 un clic sans mouvement ouvre le détail', (await wb.textContent('#detail-title')) === 'Comprendre les index PostgreSQL');
  await wb.click('#detail-close');
  await wb.click(`.card[data-id="${second.id}"] .card-edit`);
  const pencilOpens = (await wb.isVisible('#detail')) && (await wb.textContent('#detail-title')) === second.title;
  await wb.click(`.card[data-id="${second.id}"] .card-edit`);
  check('whiteboard CA-13 le crayon d\'une carte ouvre son détail, puis le referme', pencilOpens && (await wb.isHidden('#detail')));
  await drag(wb, second.id, 150, 100);
  await wb.waitForFunction(() => !document.querySelector('.card.dragging'));
  await wb.waitForTimeout(300);
  const moved = (await apiCall(popup, 'GET', `/cards/${second.id}`)).body.card;
  check('B-06 CA-3 position enregistrée au relâchement (PATCH)', moved.pos_x === 550 && moved.pos_y === 400);
  await wb.reload();
  await wb.waitForSelector(`.card[data-id="${second.id}"]`, { timeout: 5000 });
  const afterReload = await cardBox(wb, second.id);
  check('B-06 CA-3 après rechargement, la carte est à sa nouvelle place', afterReload.left === '550px' && afterReload.top === '400px');

  // Échec de l'API : on vise un port où rien n'écoute, puis on rétablit l'URL.
  await wb.evaluate(() => chrome.storage.local.set({ apiUrl: 'http://localhost:3999' }));
  await drag(wb, second.id, 200, 50);
  const reverted = await statusIs(wb, "La carte n'a pas pu être déplacée : Serveur injoignable, vérifiez qu'il est démarré puis réessayez");
  const back = await cardBox(wb, second.id);
  await wb.evaluate(() => chrome.storage.local.set({ apiUrl: 'http://localhost:3000' }));
  check("B-06 CA-3 échec de l'API : message, et carte remise à sa place d'origine", reverted && back.left === '550px' && back.top === '400px'
    && (await apiCall(popup, 'GET', `/cards/${second.id}`)).body.card.pos_x === 550);

  // B-07 : catégories.
  const web = `Web ${Date.now()}`;
  await wb.fill('#category-name', web);
  await wb.fill('#category-color', '#ff0000');
  await wb.click('#category-form button[type=submit]');
  await wb.waitForSelector(`#category-list li:has-text("${web}")`, { timeout: 5000 });
  const webId = Number(await wb.getAttribute(`#category-list li:has-text("${web}")`, 'data-id'));
  check('B-07 CA-5 catégorie créée depuis le whiteboard, avec 0 carte', webId > 0
    && (await wb.textContent(`#category-list li[data-id="${webId}"] .count`)) === '0');

  await wb.click(`.card[data-id="${second.id}"]`);
  await wb.selectOption('#detail-category', String(webId));
  await wb.waitForFunction((id) => document.querySelector(`#category-list li[data-id="${id}"] .count`)?.textContent === '1', webId);
  const confirmed = (await wb.textContent('.toast')).includes(web);
  await wb.click('.toast-close');
  check('whiteboard CA-14 changement de catégorie confirmé en haut à droite, message refermé par sa croix', confirmed && (await wb.locator('.toast').count()) === 0);
  check('B-07 ranger une carte : couleur de la catégorie sans rechargement, compteur à jour, enregistré',
    (await cardBox(wb, second.id)).color === 'rgb(255, 0, 0)'
    && (await apiCall(popup, 'GET', `/cards/${second.id}`)).body.card.category_id === webId);

  await wb.click(`#category-list .filter[data-filter="${webId}"]`);
  const onlyWeb = await wb.$$eval('.card', (els) => els.map((e) => Number(e.dataset.id)));
  await wb.click('.filter[data-filter="none"]');
  const noneVisible = await wb.$$eval('.card', (els) => els.length);
  const filterEmpty = await wb.isVisible('#filter-empty');
  await wb.click('.filter[data-filter="all"]');
  const all = await wb.$$eval('.card', (els) => els.length);
  check('B-07 CA-4 filtre par catégorie, « Non rangées » (vide ici), puis « Toutes »',
    onlyWeb.length === 1 && onlyWeb[0] === second.id && noneVisible === 0 && filterEmpty && all === 2);

  await wb.click(`#category-list li[data-id="${webId}"] .edit`);
  await wb.fill(`#category-list li[data-id="${webId}"] input:not([type=color])`, category.name);
  await wb.click(`#category-list li[data-id="${webId}"] button[type=submit]`);
  check('B-07 renommer vers un nom déjà pris → message dédié', await statusIs(wb, 'Une catégorie porte déjà ce nom.'));

  const front = `Front ${Date.now()}`;
  await wb.fill(`#category-list li[data-id="${webId}"] input:not([type=color])`, front);
  await wb.fill(`#category-list li[data-id="${webId}"] input[type=color]`, '#00aa00');
  await wb.click(`#category-list li[data-id="${webId}"] button[type=submit]`);
  await wb.waitForSelector(`#category-list li[data-id="${webId}"] .name`, { timeout: 5000 });
  check('B-07 CA-5 renommer et recolorer : liste et carte mises à jour sans rechargement',
    (await wb.textContent(`#category-list li[data-id="${webId}"] .name`)) === front
    && (await cardBox(wb, second.id)).color === 'rgb(0, 170, 0)');

  await wb.click(`#category-list li[data-id="${webId}"] .delete`);
  await wb.click('.confirm-dialog .danger-confirm');
  await wb.waitForSelector(`#category-list li[data-id="${webId}"]`, { state: 'detached', timeout: 5000 });
  check('B-07 CA-5 supprimer une catégorie : la carte reste, en gris, et n\'est plus rangée',
    (await cardBox(wb, second.id)).color === 'rgb(156, 163, 175)'
    && (await apiCall(popup, 'GET', `/cards/${second.id}`)).body.card.category_id === null
    && (await wb.textContent('#count-none')) === '1');
  await shot(wb, 'whiteboard-categories', { width: 1100, height: 650 });

  const focused = await open(id, 'whiteboard', `?card=${second.id}`);
  await focused.waitForSelector('#detail:not([hidden])', { timeout: 5000 });
  check('B-05 ?card=… (lien du popup) : carte sélectionnée et détail ouvert',
    (await focused.textContent('#detail-title')) === second.title
    && (await focused.getAttribute('#detail-link', 'href')) === second.url
    && (await focused.$eval(`.card[data-id="${second.id}"]`, (el) => el.classList.contains('selected'))));

  await focused.click('#detail-delete');
  await focused.click('.confirm-dialog .confirm-cancel');
  await focused.waitForTimeout(300);
  check('B-05 CA-6 suppression annulée : la carte reste', (await apiCall(popup, 'GET', `/cards/${second.id}`)).status === 200
    && (await focused.isVisible(`.card[data-id="${second.id}"]`)));
  await focused.click('#detail-delete');
  await focused.click('.confirm-dialog .danger-confirm');
  await focused.waitForSelector(`.card[data-id="${second.id}"]`, { state: 'detached', timeout: 5000 });
  check("B-05 CA-6 suppression confirmée : carte retirée de l'affichage et de l'API",
    (await apiCall(popup, 'GET', `/cards/${second.id}`)).status === 404 && (await focused.isHidden('#detail')));

  await apiCall(popup, 'DELETE', `/cards/${cardId}`);
  await focused.reload();
  await focused.waitForSelector('#empty:not([hidden])', { timeout: 5000 });
  await shot(focused, 'whiteboard-vide', { width: 1100, height: 650 });
  check('B-05 CA-2 aucune carte : état vide qui explique comment enregistrer', (await focused.textContent('#empty')).includes('« Enregistrer »'));

  // B-08 : « Résumer » sur une page non enregistrée (le whiteboard est vide à ce stade).
  const tabUrl = 'http://localhost:8081/2026/index-postgresql';
  const cardsBefore = (await apiCall(popup, 'GET', '/cards')).body.cards.length;
  const gen = await open(id, 'popup', `?tabId=${tabId}`);
  await gen.waitForSelector('#page-form:not([hidden])', { timeout: 5000 });
  const opened = context.waitForEvent('page', { predicate: (p) => p.url().includes('/generation.html?id='), timeout: 120_000 });
  await gen.click('#page-details summary');
  await gen.click('#summarize');
  await gen.click('.level-choice[value=beginner]');
  // Pendant l'attente : indicateur, boutons désactivés ; un clic forcé de plus n'envoie rien.
  const waiting = (await gen.isVisible('#generating')) && (await gen.isDisabled('#summarize')) && (await gen.isDisabled('#course')) && (await gen.isDisabled('#save'));
  await gen.evaluate(() => { document.getElementById('summarize').disabled = false; document.getElementById('summarize').click(); });
  const again2 = await open(id, 'popup', `?tabId=${tabId}`);
  await again2.waitForSelector('#page-form:not([hidden])', { timeout: 5000 });
  const stillBusy = (await again2.isVisible('#generating')) && (await again2.isDisabled('#course'));
  await shot(again2, 'popup-generation');
  check('B-08 CA-6 pendant la génération : indicateur et boutons désactivés, aussi dans un popup rouvert', waiting && stillBusy);
  const genPage = await opened;
  await genPage.waitForSelector('#generation:not([hidden])', { timeout: 10_000 });
  const genId = Number(new URL(genPage.url()).searchParams.get('id'));
  const created = (await apiCall(popup, 'GET', `/generations/${genId}`)).body.generation;
  const savedCards = (await apiCall(popup, 'GET', '/cards')).body.cards;
  const genCard = savedCards.find((c) => c.url === tabUrl);
  check('B-08 CA-5 page non enregistrée : carte créée, puis le résumé, ouvert dans un onglet',
    savedCards.length === cardsBefore + 1 && genCard && created.kind === 'summary' && created.sources[0].card_id === genCard.id
    && (await genPage.textContent('#generation-title')) === created.title
    && (await genPage.$$eval('#sections h2', (els) => els.map((e) => e.textContent))).join('|') === created.sections.map((x) => x.title).join('|'));
  const perCard = (await apiCall(popup, 'GET', `/generations?card_id=${genCard.id}`)).body.generations;
  check('B-08 CA-6 un deuxième clic pendant la génération n\'a rien envoyé', perCard.length === 1);
  await shot(genPage, 'generation', { width: 900, height: 900 });

  // B-09 : vue complète. La réponse du faux LLM contient une section piégée (script, image, lien javascript:).
  const view = await genPage.evaluate(() => ({
    kind: document.getElementById('generation-kind').textContent,
    meta: document.getElementById('generation-meta').textContent,
    sources: [...document.querySelectorAll('#sources li')].map((li) => {
      const [title, card] = li.querySelectorAll('a');
      return [title.textContent, title.getAttribute('href'), title.target, card.getAttribute('href')];
    }),
    sections: [...document.querySelectorAll('#sections > section h2')].map((h) => h.textContent),
    strong: document.querySelectorAll('#sections strong').length,
    dangerous: document.querySelectorAll('#sections img, #sections script, #sections [onerror]').length,
    links: [...document.querySelectorAll('#sections a')].map((a) => [a.textContent, a.getAttribute('href'), a.target]),
    title: document.title,
  }));
  check('B-09 CA-16 titre, type, fournisseur et modèle, sources cliquables dans l\'ordre, sections dans l\'ordre',
    view.kind === 'Résumé' && view.meta.includes(`Généré par ${created.provider} (modèle ${created.model})`)
    && JSON.stringify(view.sources) === JSON.stringify(created.sources.map((x) => [x.title, x.url, '_blank', `whiteboard.html?card=${x.card_id}`]))
    && view.sections.join('|') === created.sections.map((x) => x.title).join('|') && view.strong > 0);
  check('B-09 CA-16 Markdown assaini : ni script, ni image, lien javascript: neutralisé, rien n\'a été exécuté ni chargé',
    view.dangerous === 0 && view.title === `MindBoard · ${created.title}` && pixelHits === 0
    && JSON.stringify(view.links) === JSON.stringify([['documentation', 'https://www.postgresql.org/docs/', '_blank'], ['lien piégé', null, '_blank']]));

  const gen2 = await open(id, 'popup', `?tabId=${tabId}`);
  await gen2.waitForSelector('#page-form:not([hidden])', { timeout: 5000 });
  const opened2 = context.waitForEvent('page', { predicate: (p) => p.url().includes('/generation.html?id=') && p !== genPage, timeout: 120_000 });
  await gen2.click('#page-details summary');
  await gen2.click('#course');
  const levels = await gen2.$$eval('.level-choice strong', (els) => els.map((el) => el.textContent).join('|'));
  const lengthForCourse = await gen2.$('.length-choices'); // seulement pour un résumé (génération CA-39)
  await gen2.click('.level-cancel');
  const notSent = (await gen2.isHidden('#generating')) && (await gen2.isEnabled('#course'));
  await gen2.click('#course');
  await gen2.click('.level-choice[value=expert]');
  const course = await opened2;
  const courseId = Number(new URL(course.url()).searchParams.get('id'));
  const courseGen = (await apiCall(popup, 'GET', `/generations/${courseId}`)).body.generation;
  check('B-08 CA-5 « Cours » sur une page déjà enregistrée : aucune nouvelle carte, la carte existante est la source',
    (await apiCall(popup, 'GET', '/cards')).body.cards.length === cardsBefore + 1 && courseGen.kind === 'course'
    && !lengthForCourse && levels === 'Débutant|Expérimenté|Expert' && notSent && courseGen.title.endsWith('(niveau expert)')
    && courseGen.sources[0].card_id === genCard.id);

  // B-09 : depuis la carte du whiteboard, liste de ses résumés et cours, les plus récents d'abord.
  const wbGen = await open(id, 'whiteboard', `?card=${genCard.id}`);
  await wbGen.waitForFunction(() => document.querySelectorAll('#detail-generations li').length === 2, null, { timeout: 5000 });
  const listed = await wbGen.$$eval('#detail-generations li', (lis) => lis.map((li) => [li.querySelector('a').getAttribute('href'), li.querySelector('a').textContent, li.querySelector('.muted').textContent.split(' · ')[0]]));
  check('B-09 whiteboard : la carte liste son cours puis son résumé, avec un lien vers chacun',
    JSON.stringify(listed) === JSON.stringify([[`generation.html?id=${courseId}`, courseGen.title, 'Cours'], [`generation.html?id=${genId}`, created.title, 'Résumé']]));
  const fromBoard = context.waitForEvent('page', { predicate: (p) => p.url().endsWith(`/generation.html?id=${courseId}`), timeout: 10_000 });
  await wbGen.click('#detail-generations li:first-child a');
  const courseView = await fromBoard;
  await courseView.waitForSelector('#generation:not([hidden])', { timeout: 10_000 });
  const folded = await courseView.isHidden('.answers .markdown');
  await courseView.click('.answers summary');
  check('génération CA-31 cours en trois étapes, corrigés repliés puis ouverts', folded && (await courseView.isVisible('.answers .markdown'))
    && (await courseView.$$eval('#course-steps strong', (els) => els.map((el) => el.textContent).join('|'))) === "Comprendre|Appliquer|S'exercer");
  check('B-09 whiteboard : le lien ouvre le cours dans un onglet', (await courseView.textContent('#generation-kind')) === 'Cours');
  await shot(wbGen, 'whiteboard-generations', { width: 1100, height: 650 });

  // A-12, A-13 : progression, puis exercices sous le cours.
  const fresh = (await apiCall(popup, 'POST', '/generations', { kind: 'course', level: 'beginner', card_ids: [genCard.id] })).body.generation; // jamais ouvert
  const progressSaved = async () => (await apiCall(popup, 'GET', '/courses/recent')).body.courses.find((c) => c.id === fresh.id)?.progress;
  const neverOpened = await progressSaved();
  const freshView = await open(id, 'home');
  await freshView.setViewportSize({ width: 1000, height: 420 });
  await freshView.goto(`chrome-extension://${id}/generation.html?id=${fresh.id}`);
  await freshView.waitForSelector('#exercises:not([hidden])', { timeout: 10_000 });
  await freshView.waitForTimeout(700);
  const steps = [await progressSaved()];
  for (const n of [2, 5]) {
    for (let k = 1; k <= n; k++) { await freshView.locator(`#sections > :nth-child(${k}) .section-end`).scrollIntoViewIfNeeded(); await freshView.waitForTimeout(120); }
    await freshView.waitForTimeout(800);
    steps.push(await progressSaved());
  }
  await freshView.reload();
  await freshView.waitForTimeout(900);
  steps.push(await progressSaved());
  check(`A-12 CA-5 lecture : la progression avance avec les parties lues, sans dépasser 50 % tant qu'aucun exercice n'est fait, et ne recule pas (${steps})`, neverOpened === undefined
    && steps[0] < 50 && steps[0] <= steps[1] && steps[1] < 50 && steps[2] === 50 && steps[3] === 50);
  await freshView.close();
  await apiCall(popup, 'DELETE', `/generations/${fresh.id}`);

  const exercise = (n) => courseView.locator(`#exercise-list > li:nth-child(${n})`);
  const verdictOf = (n, text) => courseView.waitForFunction(([i, t]) => document.querySelector(`#exercise-list > li:nth-child(${i}) .verdict`)?.textContent === t, [n, text], { timeout: 10_000 }).then(() => true, () => false);
  await courseView.waitForSelector('#exercises:not([hidden])', { timeout: 10_000 });
  await courseView.click('#exercises-create');
  const preparing = (await courseView.isDisabled('#exercises-create')) && (await courseView.isVisible('#exercises-status .spinner'));
  await courseView.waitForSelector('#exercise-list > li', { timeout: 10_000 });
  check('A-13 CA-16, CA-17 exercices créés à la demande : attente affichée, quatre sortes, HTML de l\'IA retiré', preparing
    && (await courseView.$$eval('.exercise .tag.kind', (els) => els.map((e) => e.textContent).join())) === 'À choix,Réponse écrite,Code,Code'
    && (await courseView.$$('.exercise img')).length === 0 && (await courseView.isHidden('#exercises-intro')) && !(await courseView.textContent('#exercise-list')).includes('Une structure triée'));
  await exercise(1).locator('.exercise-actions button').click();
  const emptyRefused = (await exercise(1).locator('.error').textContent()) === 'Cochez au moins un choix.';
  await exercise(1).locator('input[value="0"]').check();
  await exercise(1).locator('.exercise-actions button').click();
  const almost = await verdictOf(1, 'Presque');
  await exercise(1).locator('input[value="2"]').check();
  const marksCleared = (await exercise(1).locator('.option.good').count()) === 0;
  await exercise(1).locator('.exercise-actions button').click();
  check('A-13 CA-12 à choix : réponse vide refusée, presque, puis correct ; l\'ancienne correction s\'efface', emptyRefused && almost && marksCleared
    && (await verdictOf(1, 'Correct')) && (await exercise(1).locator('.option.good').count()) === 2 && (await courseView.textContent('#exercises-score')) === '1 / 4 réussis');
  await exercise(2).locator('textarea').fill('LLM indisponible');
  await exercise(2).locator('.exercise-actions button').click();
  await courseView.waitForFunction(() => document.querySelector('#exercise-list > li:nth-child(2) > .error').textContent.includes('indisponibles'), null, { timeout: 5000 });
  const answerKept = (await exercise(2).locator('textarea').inputValue()) === 'LLM indisponible';
  await exercise(2).locator('textarea').fill('Un index trie.');
  await exercise(2).locator('.exercise-actions button').click();
  check('A-13 CA-13 écrit : IA indisponible, la réponse reste ; puis corrigée', answerKept && (await verdictOf(2, 'Correct')));
  const runs = async (n, code, wanted) => {
    await exercise(n).locator('textarea').fill(code);
    await exercise(n).locator('.run').click();
    return courseView.waitForFunction(([i, t]) => document.querySelector(`#exercise-list > li:nth-child(${i}) .run-output`)?.textContent.includes(t), [n, wanted], { timeout: 12_000 }).then(() => true, () => false);
  };
  const sqlRuns = await runs(3, 'SELECT * FROM clients ORDER BY id', '2  | Tom\n(2 lignes)');
  const sqlFails = (await runs(3, 'SELECT * FROM rien', 'no such table: rien')) && (await exercise(3).locator('.run-output.failed').count()) === 1;
  await runs(3, 'SELECT * FROM clients', 'Ana');
  // Coloration (CA-21) : texte identique à la saisie, mots colorés, et le <pre> coloré exactement sous la zone de saisie
  const colors = await exercise(3).evaluate((li) => {
    const area = li.querySelector('textarea.code');
    const back = li.querySelector('.code-highlight');
    const [a, b] = [area, back].map((e) => e.getBoundingClientRect());
    const props = ['font-family', 'font-size', 'line-height', 'letter-spacing', 'tab-size', 'white-space', 'padding-top', 'padding-left', 'border-top-width', 'border-left-width'];
    const [sa, sb] = [area, back].map((e) => getComputedStyle(e));
    return { same: back.textContent === `${area.value}\n`, words: [...back.querySelectorAll('[class^=tok-]')].map((e) => `${e.className}:${e.textContent}`).join(),
      box: ['left', 'top', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) < 0.5), style: props.filter((p) => sa.getPropertyValue(p) !== sb.getPropertyValue(p)).join(),
      hidden: sa.color === 'rgba(0, 0, 0, 0)', setup: li.querySelectorAll('.setup .tok-keyword').length > 0 };
  });
  check(`A-13 CA-21 SQL coloré pendant la frappe, calé sous la saisie (${colors.words}${colors.style && ` ; diffère : ${colors.style}`})`,
    colors.same && colors.words === 'tok-keyword:SELECT,tok-keyword:FROM' && colors.box && !colors.style && colors.hidden && colors.setup);
  await shot(courseView, 'exercices', { width: 1100, height: 1500 });
  await exercise(3).locator('.exercise-actions button').click();
  const sqlCorrected = (await verdictOf(3, 'Correct')) && (await exercise(3).locator('.correction').textContent()).includes('Résultat reçu : 5 lignes');
  check('A-13 CA-18 SQL exécuté dans le navigateur, erreur montrée, résultat transmis à la correction', sqlRuns && sqlFails && sqlCorrected);
  const jsRuns = await runs(4, 'console.log([1, 2].length + 1)', '3');
  const jsIsolated = await runs(4, "console.log([typeof fetch, typeof chrome, typeof document, typeof self].join())", 'undefined,undefined,undefined,undefined');
  const jsStopped = await runs(4, "console.log('avant'); while (true) {}", 'avant\nArrêté');
  const stillAlive = await runs(4, 'console.log(3)', '3');
  check('A-13 CA-18 JavaScript : exécuté, sans réseau ni chrome ni page ; boucle infinie arrêtée, la page répond toujours', jsRuns && jsIsolated && jsStopped && stillAlive);
  // Dans un setTimeout : Playwright lève l'interdiction pour le code qu'il évalue lui-même
  const pageEval = await courseView.evaluate(() => new Promise((done) => setTimeout(() => { try { done((0, eval)('1')); } catch { done('refusé'); } })));
  check('A-13 CA-19 eval reste interdit dans les pages de l\'extension', pageEval === 'refusé');
  await courseView.reload();
  await courseView.waitForSelector('#exercise-list > li', { timeout: 10_000 });
  check('A-13 CA-15 page rouverte : dernières réponses et corrections retrouvées', (await courseView.$$eval('.verdict', (els) => els.map((e) => e.textContent).join())) === 'Correct,Correct,Correct,'
    && (await exercise(2).locator('textarea').inputValue()) === 'Un index trie.' && (await exercise(1).locator('input:checked').count()) === 2);
  const recentHome = await open(id, 'home');
  await recentHome.waitForSelector('.course-card', { timeout: 5000 });
  const shownProgress = () => recentHome.textContent('.course-card .course-progress strong');
  const threeOfFour = await shownProgress(); // tout lu, 3 exercices faits sur 4
  await exercise(4).locator('textarea').fill('console.log(3)');
  await exercise(4).locator('.exercise-actions button').click();
  await verdictOf(4, 'Correct');
  await recentHome.reload();
  await recentHome.waitForSelector('.course-card', { timeout: 5000 });
  check(`A-12 CA-1 progression : 100 % seulement quand tout est lu et que chaque exercice a une réponse (${threeOfFour} puis ${await shownProgress()})`, threeOfFour === '87 %' && (await shownProgress()) === '100 %');
  check('A-12 CA-4 accueil : cours récent avec sa progression, à la place des catégories', (await recentHome.$eval('.course-card', (e) => [e.querySelector('.course-progress strong').textContent, e.querySelector('[role=progressbar]').ariaValueNow, e.querySelector('.course-resume').textContent].join())) === '100 %,100,Revoir'
    && (await recentHome.getAttribute('.course-title', 'href')) === `generation.html?id=${courseId}` && (await recentHome.$('#favorites')) === null);
  await recentHome.close();

  // Changer le texte : le résumé débutant existe déjà (genId), le résumé expert non.
  const picked = () => courseView.$$eval('#change input:checked', (els) => els.filter((el) => el.offsetParent).map((el) => el.value).join()); // la longueur est masquée pour un cours
  const pick = (value) => courseView.check(`#change input[value=${value}]`);
  const viewId = () => Number(new URL(courseView.url()).searchParams.get('id'));
  const ready = () => courseView.waitForSelector('#change:not([hidden])', { timeout: 10_000 });
  const atFirst = (await picked()) === 'course,expert' && (await courseView.isDisabled('#change-submit'));
  await pick('summary');
  await pick('beginner');
  await courseView.click('#change-submit');
  await courseView.waitForURL(`**/generation.html?id=${genId}`, { timeout: 10_000 });
  await ready();
  check('génération CA-33 changer le texte : la version déjà écrite est rouverte, sans nouvelle génération', atFirst && (await picked()) === 'summary,short,beginner'
    && (await apiCall(popup, 'GET', `/generations?card_id=${genCard.id}`)).body.generations.length === 2);
  await pick('expert');
  await courseView.click('#change-submit');
  const changeWaiting = (await courseView.isDisabled('#change-submit')) && (await courseView.isVisible('#change .spinner')) && (await courseView.isVisible('#sections'));
  await courseView.waitForURL((url) => ![genId, courseId].includes(Number(url.searchParams.get('id'))), { timeout: 120_000 });
  await ready();
  const changed = (await apiCall(popup, 'GET', `/generations/${viewId()}`)).body.generation;
  check('génération CA-32 changer le texte : nouvelle version sur les mêmes cartes, attente affichée, originaux conservés',
    changeWaiting && changed.kind === 'summary' && changed.title.endsWith('(concis, niveau expert)') && changed.sources.map((x) => x.card_id).join() === String(genCard.id)
    && (await picked()) === 'summary,short,expert' && (await apiCall(popup, 'GET', `/generations/${courseId}`)).status === 200);

  // 503 : page dont le contenu fait échouer le faux LLM.
  const downTab = await context.newPage();
  await downTab.goto('http://localhost:8081/llm-indisponible');
  const downId = await popup.evaluate(async () => (await chrome.tabs.query({ url: 'http://localhost/*' })).find((t) => t.url.includes('llm-indisponible'))?.id);
  const down = await open(id, 'popup', `?tabId=${downId}`);
  await down.waitForSelector('#page-form:not([hidden])', { timeout: 5000 });
  await down.click('#page-details summary');
  await down.click('#summarize');
  await down.click('.level-choice[value=beginner]');
  check('B-08 CA-7 503 : message dédié, boutons réactivés',
    await statusIs(down, "Les services d'IA sont indisponibles, réessayez plus tard", 120_000).then(async (ok) => ok && !(await down.isDisabled('#summarize')) && !(await down.isVisible('#generating'))));

  // B-10 : trois cartes, sélectionnées dans un ordre différent de leur ordre de création.
  const mk = async (n, x, y, content = 'Contenu de test pour la génération multi-cartes.') => (await apiCall(popup, 'POST', '/cards', {
    url: `https://exemple.fr/b10-${Date.now()}-${n}`, title: `Carte B-10 n° ${n}`, kind: 'article', content, pos_x: x, pos_y: y,
  })).body.card;
  const [c1, c2, c3] = [await mk(1, 300, 40), await mk(2, 600, 40), await mk(3, 900, 40)];
  const cDown = await mk(4, 300, 300, 'LLM indisponible : page de test.');
  const multi = await open(id, 'whiteboard');
  await multi.waitForSelector(`.card[data-id="${c3.id}"]`, { timeout: 5000 });
  const badges = () => multi.$$eval('.card.picked', (els) => els.map((el) => [Number(el.dataset.id), el.querySelector('.pick-order').textContent]).sort((a, b) => a[1] - b[1]));
  check('B-10 aucune sélection : barre de sélection masquée', await multi.isHidden('#selection-bar'));
  for (const c of [c3, c1, c2]) await multi.click(`.card[data-id="${c.id}"]`, { modifiers: ['Shift'] });
  await multi.click(`.card[data-id="${c1.id}"]`, { modifiers: ['Control'] }); // retirée : c2 remonte
  await multi.click(`.card[data-id="${c1.id}"]`, { modifiers: ['Shift'] }); // réajoutée à la fin
  check('B-10 Maj/Ctrl+clic : numéros dans l\'ordre de sélection, une carte retirée puis réajoutée passe à la fin, détail non ouvert',
    JSON.stringify(await badges()) === JSON.stringify([[c3.id, '1'], [c2.id, '2'], [c1.id, '3']])
    && (await multi.textContent('#selection-count')) === '3 cartes sélectionnées, dans l\'ordre des numéros' && (await multi.isHidden('#detail')));
  await shot(multi, 'whiteboard-selection', { width: 1300, height: 650 });
  const centre = await multi.evaluate(() => { const box = document.querySelector('#selection-bar').getBoundingClientRect(); return Math.abs((box.left + box.right) / 2 - innerWidth / 2); });
  await multi.fill('#selection-playlist-name', 'Veille');
  await multi.click('#selection-playlist');
  const savedList = await multi.waitForFunction(async () => (await chrome.storage.local.get('playlists')).playlists?.[0]?.name === 'Veille', null, { timeout: 5000 }).then(() => true, () => false);
  const savedIds = (await multi.evaluate(() => chrome.storage.local.get('playlists'))).playlists[0].cardIds;
  check('whiteboard CA-19 barre centrée dans la fenêtre : playlist nommée et enregistrée dans l\'ordre de sélection', centre < 2 && savedList && JSON.stringify(savedIds) === JSON.stringify([c3.id, c2.id, c1.id]));
  await multi.click('#playlist-list button');
  const playlistBack = await multi.waitForFunction(() => document.querySelectorAll('.playlist-title').length === 3, null, { timeout: 5000 }).then(() => true, () => false);
  const order = await multi.$$eval('.playlist-title', (all) => all.map((e) => e.textContent).join('|'));
  check('whiteboard CA-19 « Mes playlists » sous les catégories : le lecteur rouvre la liste dans son ordre', playlistBack && order === [c3, c2, c1].map((c) => c.title).join('|'));
  await multi.click('.modal-close');

  const readOrder = async () => {
    await multi.waitForFunction(() => document.querySelectorAll('.playlist-title').length === 3, null, { timeout: 5000 });
    const titles = await multi.$$eval('.playlist-title', (all) => all.map((e) => e.textContent).join('|'));
    await multi.click('.modal-close');
    return titles === [c3, c2, c1].map((c) => c.title).join('|');
  };
  await multi.click('#selection-play');
  const fromBar = await readOrder();
  await multi.click('#playlist');
  check('whiteboard CA-15 « Lire » et « Playlist » lisent la sélection dans l\'ordre des numéros', fromBar && await readOrder());
  await multi.click('#selection-clear');
  await multi.click('#playlist');
  await multi.click('.playlist-choice');
  check('whiteboard CA-15 sans sélection, « Playlist » ouvre les playlists enregistrées', await readOrder());

  // La génération à plusieurs cartes passe par l'API : l'interface ne la propose plus, la page de lecture la montre toujours.
  const multiGen = (await apiCall(popup, 'POST', '/generations', { kind: 'course', card_ids: [c3.id, c2.id, c1.id] })).body.generation;
  const multiPage = await open(id, 'generation', `?id=${multiGen.id}`);
  await multiPage.waitForSelector('#generation:not([hidden])', { timeout: 10_000 });
  check('B-10 CA-17 cours de 3 cartes : sources dans l\'ordre demandé, dans la vue',
    (await multiPage.$$eval('#sources li a:first-child', (as) => as.map((a) => a.textContent))).join('|') === [c3, c2, c1].map((c) => c.title).join('|'));

  // Sélection depuis le détail de la carte, puis 503 : la sélection est gardée pour réessayer.
  await multi.click(`.card[data-id="${cDown.id}"]`);
  await multi.click('#detail-pick');
  await multi.click(`.card[data-id="${c2.id}"]`, { modifiers: ['Shift'] });
  const pickedFromDetail = JSON.stringify(await badges()) === JSON.stringify([[cDown.id, '1'], [c2.id, '2']])
    && (await multi.textContent('#detail-pick')) === 'Retirer de la sélection';
  await multi.click('#detail-summary');
  await multi.click('.level-choice[value=beginner]');
  check('B-10 « Ajouter à la sélection » depuis le détail ; 503 : message dédié, sélection gardée, boutons réactivés',
    pickedFromDetail && await statusIs(multi, "Les services d'IA sont indisponibles, réessayez plus tard", 120_000).then(async (ok) => ok
      && (await badges()).length === 2 && !(await multi.isDisabled('#detail-summary')) && (await multi.isHidden('#selection-generating'))));

  // B-11 : clé LLM depuis la page d'options (déjà ouverte avant la connexion : elle suit onTokenChange).
  const llmStatusIs = (text, timeout = 5000) => options.waitForFunction((t) => document.getElementById('llm-status').textContent === t, text, { timeout }).then(() => true, () => false);
  // Lignes du choix : texte, et celle qui est utilisée
  const choices = () => options.$$eval('#llm-choices .choice', (rows) => rows.map((row) => [row.querySelector('.choice-text').innerText.replace(/\s*\n\s*/g, ' · '),
    row.querySelector('input').checked && row.classList.contains('active') && row.querySelector('.choice-state').textContent === 'Utilisé']));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const FREE = 'Service gratuit · Inclus dans MindBoard, rien à configurer.';
  const serverKeys = async () => (await apiCall(popup, 'GET', '/me/llm-keys')).body.llm_keys;
  const storageHas = (secret) => options.evaluate(async (s) => JSON.stringify(await chrome.storage.local.get(null)).includes(s), secret);
  await options.waitForSelector('#llm-panel:not([hidden])', { timeout: 5000 });
  await options.waitForFunction(() => document.querySelector('#llm-free.active'), null, { timeout: 5000 });
  check('B-11 CA-16 connecté, sans clé : service gratuit utilisé', same(await choices(), [[FREE, true]]) && (await options.isHidden('#llm-logged-out')));
  await options.click('#llm-details summary');
  check('B-13 CA-20 paramètres : œil sur la clé d\'API', await eyeWorks(options, '#llm-api-key'));
  // URL en http:// : le champ type=url l'accepte, l'API la refuse.
  await options.fill('#llm-url', 'http://api.exemple.fr/v1');
  await options.fill('#llm-model', 'modele-test');
  await options.fill('#llm-api-key', 'sk-refusee-0000');
  await options.click('#llm-save');
  check('B-11 CA-3 URL en http:// : message, champ de la clé vidé, rien d\'enregistré',
    await llmStatusIs("L'URL doit commencer par https:// et ne contenir ni identifiant, ni « ? », ni « # »."
    ) && (await options.inputValue('#llm-api-key')) === '' && (await serverKeys()).length === 0);
  await options.fill('#llm-url', 'https://api.exemple.fr/v1/');
  await options.fill('#llm-api-key', 'sk-test-secret-1234');
  await options.click('#llm-save');
  const ONE = 'modele-test · api.exemple.fr · ••••1234';
  const TWO = 'autre-modele · llm.exemple.fr · ••••9876';
  check('B-11 CA-7 clé ajoutée : ••••1234 affiché et utilisé, champ vidé, clé absente de chrome.storage',
    await llmStatusIs('Clé enregistrée et utilisée.') && same(await choices(), [[FREE, false], [ONE, true]])
    && (await options.inputValue('#llm-api-key')) === '' && !(await storageHas('sk-test-secret')) && !JSON.stringify(await serverKeys()).includes('sk-test'));
  await options.click('#llm-details summary'); // replié après l'ajout
  await options.fill('#llm-url', 'https://llm.exemple.fr/v1');
  await options.fill('#llm-model', 'autre-modele');
  await options.fill('#llm-api-key', 'sk-autre-cle-9876');
  await options.click('#llm-save');
  await options.waitForFunction(() => document.querySelectorAll('.own-key').length === 2, null, { timeout: 5000 });
  check('B-11 CA-14 seconde clé : elle est utilisée, la première est gardée', same(await choices(), [[FREE, false], [ONE, false], [TWO, true]]));
  await shot(options, 'options-cle-llm', { width: 1280, height: 900 });
  await options.click('#llm-free');
  check('B-11 CA-16 un clic sur le service gratuit : clés gardées, aucune utilisée',
    await llmStatusIs('Service gratuit utilisé. Vos clés restent enregistrées.') && same(await choices(), [[FREE, true], [ONE, false], [TWO, false]])
    && same((await serverKeys()).map((k) => k.active), [false, false]));
  await options.click(`.own-key .choice:has-text("modele-test")`);
  await llmStatusIs('Votre clé est utilisée.');
  await options.reload();
  await options.waitForFunction(() => document.querySelectorAll('.own-key').length === 2, null, { timeout: 5000 });
  check('B-11 CA-16 un clic sur une clé : utilisée, toujours après rechargement', same(await choices(), [[FREE, false], [ONE, true], [TWO, false]]));
  await options.evaluate(() => chrome.storage.local.set({ apiUrl: 'http://localhost:3999' }));
  await options.click('#llm-free');
  const failedSwitch = await llmStatusIs("Serveur injoignable, vérifiez qu'il est démarré puis réessayez") && same(await choices(), [[FREE, false], [ONE, true], [TWO, false]]);
  await options.evaluate(() => chrome.storage.local.set({ apiUrl: 'http://localhost:3000' }));
  check('B-11 CA-16 échec : message, et l\'ancien choix reste affiché', failedSwitch);
  await options.click('.own-key .choice-delete');
  await options.click('.confirm-dialog .confirm-cancel');
  await options.waitForTimeout(300);
  const keptAfterCancel = (await serverKeys()).length === 2;
  await options.click('.own-key .choice-delete');
  await options.click('.confirm-dialog .danger-confirm');
  check('B-11 CA-7, CA-15 supprimer la clé utilisée : annulation sans effet, puis retour au service gratuit, l\'autre gardée',
    keptAfterCancel && await llmStatusIs('Clé supprimée.') && same(await choices(), [[FREE, true], [TWO, false]]));

  // B-12 : navigation, accueil et bibliothèque. Compte neuf, pour partir d'un état connu.
  const navLabels = (tab) => tab.$$eval('#app-nav .nav-list .label', (els) => els.map((el) => el.textContent).join('|'));
  const currentPage = (tab) => tab.$eval('#app-nav [aria-current=page] .label', (el) => el.textContent);
  const NAV = 'Accueil|Bibliothèque|Mes Favoris|Whiteboard|Paramètres';
  check('B-12 CA-1 navigation identique sur le whiteboard, les paramètres et la vue d\'une génération',
    (await navLabels(multi)) === NAV && (await navLabels(options)) === NAV && (await navLabels(multiPage)) === NAV
    && (await currentPage(multi)) === 'Whiteboard' && (await currentPage(options)) === 'Paramètres');
  const loginPage = (tab) => tab.waitForURL(/\/login\.html$/, { timeout: 5000 }).then(() => tab.waitForSelector('#login-form', { timeout: 5000 })).then(() => true, () => false);
  const logoutFrom = [];
  for (const page of ['home', 'library', 'whiteboard', 'profile', `generation.html?id=${genId}`]) {
    const { token } = await popup.evaluate(() => chrome.storage.local.get('token'));
    const tab = await open(id, page.split('.')[0], page.includes('?') ? page.slice(page.indexOf('?')) : '');
    await tab.waitForSelector('#app-nav .logout', { timeout: 5000 });
    await tab.click('#app-nav .logout');
    const arrived = await loginPage(tab);
    await tab.waitForTimeout(300); // aucun rechargement ne doit ramener à la page précédente
    logoutFrom.push(arrived && tab.url().endsWith('/login.html') && !('token' in await tab.evaluate(() => chrome.storage.local.get('token'))));
    if (page === 'home') await shot(tab, 'page-connexion', { width: 1280, height: 760 });
    await tab.close();
    await popup.evaluate((t) => chrome.storage.local.set({ token: t }), token);
  }
  check('auth CA-24 « Déconnexion » depuis accueil, bibliothèque, whiteboard, profil et résumé → page de connexion', logoutFrom.length === 5 && logoutFrom.every(Boolean));
  await popup.waitForSelector('#main-view:not([hidden])', { timeout: 5000 });
  const openPage2 = await open(id, 'profile');
  await openPage2.waitForSelector('#app-nav .logout', { timeout: 5000 });
  const { token: popupOut } = await popup.evaluate(() => chrome.storage.local.get('token'));
  await popup.click('#account summary');
  await popup.click('#logout');
  check('auth CA-24 « Déconnexion » du popup : la page ouverte passe aussi à la page de connexion', await loginPage(openPage2));
  await openPage2.close();
  await popup.evaluate((t) => chrome.storage.local.set({ token: t }), popupOut);
  await popup.waitForSelector('#main-view:not([hidden])', { timeout: 5000 });
  await options.waitForSelector('#app-nav .logout', { timeout: 5000 });
  await options.click('#app-nav .logout');
  const optionsLeft = await loginPage(options);
  await popup.waitForSelector('#login-view:not([hidden])', { timeout: 5000 });
  const home = await open(id, 'home');
  const library = await open(id, 'library');
  check('B-12 CA-2 sans jeton : accueil et bibliothèque invitent à se connecter', (await home.isVisible('#logged-out'))
    && (await library.isVisible('#logged-out')) && (await home.isHidden('#content')) && (await library.isHidden('#content')));
  await popup.click('#show-register');
  await popup.fill('#register-first-name', 'Zoé');
  await popup.fill('#register-last-name', 'Petit');
  await popup.fill('#register-email', `zoe.${Date.now()}@exemple.fr`);
  await popup.fill('#register-password', 'au-moins-8');
  await popup.click('#register-form button[type=submit]');
  await popup.waitForSelector('#recovery-panel:not([hidden])', { timeout: 5000 });
  await popup.click('#recovery-panel button.primary');
  const backHome = await options.waitForURL(/\/home\.html$/, { timeout: 5000 }).then(() => true, () => false);
  check('auth CA-24 paramètres → page de connexion, puis accueil une fois connecté', optionsLeft && backHome);
  await options.goto(`chrome-extension://${id}/options.html`); // la suite utilise cet onglet comme page d'options
  await home.waitForSelector('#content:not([hidden])', { timeout: 5000 });
  await home.waitForSelector('#queue-empty:not([hidden])', { timeout: 5000 });
  check('B-12 CA-1, CA-10 accueil connecté : prénom, compte dans la navigation, fil vide expliqué',
    (await home.textContent('#greeting')).startsWith('Bonjour Zoé') && (await home.textContent('#app-nav .account')).includes('Zoé Petit')
    && (await home.textContent('#queue-empty')).includes('icône MindBoard'));

  const cats = [];
  for (const name of ['Alpha', 'Bêta', 'Gamma', 'Delta']) cats.push((await apiCall(popup, 'POST', '/categories', { name })).body.category);
  const own = [];
  for (const n of [1, 2, 3, 4, 5]) {
    own.push((await apiCall(popup, 'POST', '/cards', {
      url: `https://exemple.fr/b12-${n}`, title: n === 4 ? '<b>Été</b> en base' : `Article n° ${n}`, kind: 'article',
      content: n === 5 ? 'LLM indisponible : page de test.' : 'Contenu de test.', category_id: n <= 3 ? cats[2].id : null,
    })).body.card);
  }
  await home.reload();
  const queue = () => home.$$eval('#queue .article-row', (els) => els.map((el) => Number(el.dataset.id)));
  await home.waitForFunction(() => document.querySelectorAll('#queue .article-row').length === 3, null, { timeout: 5000 });
  check('B-12 CA-3 fil d\'attente : 3 plus récentes sur 5, puis « Voir tout »', JSON.stringify(await queue()) === JSON.stringify([own[4].id, own[3].id, own[2].id])
    && (await home.textContent('#queue-count')) === '5' && (await home.getAttribute('#queue-all', 'href')) === 'library.html?status=pending');

  const pageLabel = () => home.textContent('#queue-page');
  const firstPage = (await pageLabel()) === '1 / 2' && (await home.isDisabled('#queue-prev'));
  await home.click('#queue-next');
  const onSecondPage = JSON.stringify(await queue()) === JSON.stringify([own[1].id, own[0].id]) && (await pageLabel()) === '2 / 2' && (await home.isDisabled('#queue-next'));
  await home.click('#queue-prev');
  check('B-12 CA-3 fil d\'attente : pages de 3, précédent et suivant', firstPage && onSecondPage && JSON.stringify(await queue()) === JSON.stringify([own[4].id, own[3].id, own[2].id]));

  const row = (cid) => `#queue .article-row[data-id="${cid}"]`;
  const blockedFirst = (await home.isDisabled(`${row(own[4].id)} button[data-kind=summary]`)) && (await home.isDisabled(`${row(own[4].id)} button[data-kind=course]`));
  const categoryInDb = async (n) => (await apiCall(popup, 'GET', `/cards/${own[n].id}`)).body.card.category_id;
  for (const n of [4, 3]) {
    await home.click(`${row(own[n].id)} .category-picker > summary`);
    await home.click(`${row(own[n].id)} .category-option:has-text("Gamma")`);
    await home.waitForSelector(`${row(own[n].id)} button[data-kind=summary]:not([disabled])`, { timeout: 5000 });
  }
  const notSavedYet = (await categoryInDb(4)) === null;
  await home.click(`${row(own[4].id)} button[data-kind=summary]`);
  await home.click('.level-choice[value=beginner]');
  check('B-12 CA-4 échec (503) : message, la carte reste et ses boutons sont réactivés',
    await statusIs(home, "Les services d'IA sont indisponibles, réessayez plus tard", 120_000)
    && (await queue()).includes(own[4].id) && !(await home.isDisabled(`${row(own[4].id)} button[data-kind=summary]`)));
  check('B-12 CA-31 fil d\'attente : sans catégorie, rien à générer ; la choisir active les boutons, et seul le clic range l\'article',
    blockedFirst && notSavedYet && (await categoryInDb(4)) === cats[2].id && (await categoryInDb(3)) === null);
  await home.click(`${row(own[3].id)} button[data-kind=course]`);
  await home.click('.level-choice[value=beginner]');
  const rowBusy = (await home.isDisabled(`${row(own[3].id)} button[data-kind=course]`)) && (await home.isDisabled(`${row(own[3].id)} button[data-kind=summary]`))
    && (await home.isVisible(`${row(own[3].id)} .spinner`)) && !(await home.isDisabled(`${row(own[2].id)} button[data-kind=course]`));
  await home.waitForSelector(row(own[3].id), { state: 'detached', timeout: 120_000 });
  const made = (await apiCall(popup, 'GET', `/generations?card_id=${own[3].id}`)).body.generations;
  check('B-12 CA-4 succès : attente sur sa ligne seulement, un seul cours, la carte quitte le fil, lien vers le résultat',
    rowBusy && made.length === 1 && made[0].kind === 'course' && (await home.getAttribute('#status a', 'href')) === `generation.html?id=${made[0].id}`
    && JSON.stringify(await queue()) === JSON.stringify([own[4].id, own[2].id, own[1].id]));

  for (const n of [4, 3]) await apiCall(popup, 'PATCH', `/cards/${own[n].id}`, { category_id: null }); // de nouveau sans catégorie, pour la suite
  const widths = [];
  for (const width of [1280, 1512, 1920, 2560]) {
    await home.setViewportSize({ width, height: 860 });
    widths.push(await home.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      const page = getComputedStyle(document.querySelector('.page'));
      const right = innerWidth - parseFloat(page.paddingRight);
      const left = box('#app-nav').right + parseFloat(page.paddingLeft);
      const queue = document.getElementById('queue').closest('section').getBoundingClientRect();
      const reco = box('#reco');
      const courses = document.getElementById('courses-title').closest('section').getBoundingClientRect();
      const share = queue.width / (queue.width + reco.width);
      return Math.abs(queue.left - left) < 2 && Math.abs(reco.right - right) < 20 && Math.abs(queue.top - reco.top) < 2
        && Math.abs(share - 2 / 3) < 0.02 && courses.top >= Math.max(queue.bottom, reco.bottom) && Math.abs(courses.right - reco.right) < 2;
    }));
  }
  check(`B-12 CA-23 accueil : fil d'attente sur deux tiers, recommandations à droite, cours en dessous${widths.every(Boolean) ? '' : ` (${widths})`}`, widths.every(Boolean));
  const lines = [];
  for (const width of [1150, 1280, 1500]) {
    await home.setViewportSize({ width, height: 900 });
    lines.push(await home.evaluate(() => {
      const [queue, reco] = ['.home-queue > .section-header', '#reco > .section-header'].map((s) => document.querySelector(s).getBoundingClientRect().bottom);
      const link = document.querySelector('.section-header p > a#reco-edit');
      return Math.abs(queue - reco) < 1 && link?.getAttribute('href') === 'options.html#interests' && link.textContent.trim() === "centres d'intérêt";
    }));
  }
  await home.setViewportSize({ width: 1440, height: 780 });
  const fit = await home.evaluate(() => [document.querySelector('.home-courses').getBoundingClientRect().bottom, innerHeight]);
  check(`B-12 CA-23 accueil : cours récemment consultés visibles sans défiler (${fit.map(Math.round)})`, fit[0] <= fit[1]);
  check(`B-12 CA-23 accueil : les deux barres de séparation sur la même ligne, « centres d'intérêt » est un lien vers les paramètres${lines.every(Boolean) ? '' : ` (${lines})`}`, lines.every(Boolean));
  const barStays = [];
  for (const page of ['home', 'library', 'profile', 'options', 'generation', 'whiteboard']) {
    const tab = await open(id, page, page === 'generation' ? `?id=${made[0].id}` : '');
    await tab.setViewportSize({ width: 1280, height: 420 });
    await tab.waitForSelector('#app-nav .account', { timeout: 5000 });
    await tab.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    barStays.push(await tab.evaluate(() => ['#search', '.add-article'].every((s) => {
      const box = document.querySelector(s).getBoundingClientRect();
      return box.top >= 0 && box.bottom <= 100 && box.right <= innerWidth;
    })));
    await tab.close();
  }
  check('B-12 CA-24 recherche et « Ajouter un article » visibles en haut de chaque page, même après défilement', barStays.every(Boolean));
  await home.setViewportSize({ width: 1512, height: 860 });
  await shot(home, 'accueil', { width: 1512, height: 1000 });
  await home.setViewportSize({ width: 1280, height: 720 });

  // La recherche de l'accueil mène à la bibliothèque.
  await home.fill('#search', 'ete');
  await home.press('#search', 'Enter');
  await home.waitForURL(/library\.html\?q=ete/);
  const listedRows = (tab) => tab.$$eval('#articles .article-row', (els) => els.map((el) => Number(el.dataset.id)));
  await home.waitForSelector('#articles .article-row', { timeout: 5000 });
  check('B-12 CA-7, CA-11 recherche depuis l\'accueil, sans accent ; titre HTML affiché en texte', JSON.stringify(await listedRows(home)) === JSON.stringify([own[3].id])
    && (await home.textContent('#articles .article-title')) === '<b>Été</b> en base' && (await home.inputValue('#search')) === 'ete');
  await home.fill('#search', '');
  await home.click(`#filter-category [data-category="${cats[2].id}"]`);
  await home.selectOption('#sort', 'oldest');
  const oldest = JSON.stringify(await listedRows(home)) === JSON.stringify([own[0].id, own[1].id, own[2].id]);
  await home.check('#filter-status input[value=course]', { force: true });
  check('B-12 CA-7, CA-10 filtres combinés, tri, puis « aucun résultat »', oldest && (await listedRows(home)).length === 0 && (await home.isVisible('#no-result')));
  await home.click('#filter-category [data-category="all"]');
  check('B-12 CA-8 état « Cours » : lien vers la génération', (await home.getAttribute('#articles a.badge', 'href')) === `generation.html?id=${made[0].id}`);

  await home.check('#filter-status input[value=all]', { force: true });
  const target = `#articles .article-row[data-id="${own[0].id}"]`;
  await home.click(`${target} .menu > summary`);
  await home.click(`${target} .delete`);
  await home.click('.confirm-dialog .confirm-cancel');
  const keptRow = await home.isVisible(target);
  await home.click(`${target} .menu > summary`);
  await home.click(`${target} .delete`);
  await home.click('.confirm-dialog .danger-confirm');
  await home.waitForSelector(target, { state: 'detached', timeout: 5000 });
  check('B-12 CA-9 suppression : annulée sans effet, puis confirmée sans rechargement', keptRow
    && (await apiCall(popup, 'GET', `/cards/${own[0].id}`)).status === 404 && (await home.textContent('#result-count')) === '4 articles');

  await home.click('#view-grid');
  await home.reload();
  await home.waitForSelector('#articles .article-row', { timeout: 5000 });
  const gridKept = await home.$eval('#articles', (el) => el.classList.contains('grid'));
  await home.click('#view-list');
  check('B-12 CA-13 vue en grille conservée après rechargement, puis retour à la liste',
    gridKept && !(await home.$eval('#articles', (el) => el.classList.contains('grid'))));

  await home.goto(`chrome-extension://${id}/library.html`); // sans la recherche « ete », qui cacherait le nouvel article
  await home.waitForSelector('#articles .article-row', { timeout: 5000 });

  // Vue par catégorie : un encart par catégorie, puis « Sans catégorie » ; renommage au crayon.
  await home.click('#view-grid');
  const panels = () => home.$$eval('#articles .library-panel', (els) => els.map((el) =>
    [el.querySelector('h2').textContent, ...[...el.querySelectorAll('.article-row')].map((row) => Number(row.dataset.id))]));
  const columns = await home.$eval('#articles', (el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
  check('CA-21 bibliothèque : 3 colonnes, un encart par catégorie avec ses articles, puis « Sans catégorie »', columns === 3
    && JSON.stringify(await panels()) === JSON.stringify([['Alpha'], ['Bêta'], ['Delta'], ['Gamma', own[2].id, own[1].id], ['Sans catégorie', own[4].id, own[3].id]]));
  await shot(home, 'bibliotheque', { width: 1440, height: 900 });
  await home.fill('#search', 'ete');
  check('CA-21 avec une recherche : seulement les encarts qui ont un résultat', JSON.stringify(await panels()) === JSON.stringify([['Sans catégorie', own[3].id]]));
  await home.fill('#search', '');
  const alpha = `#articles .library-panel[data-category="${cats[0].id}"]`;
  const alphaName = async () => (await apiCall(popup, 'GET', '/categories')).body.categories.find((c) => c.id === cats[0].id).name;
  await home.click(`${alpha} .rename`);
  await home.fill(`${alpha} input`, 'Gamma');
  await home.press(`${alpha} input`, 'Enter');
  const renameRefused = (await statusIs(home, 'Une catégorie porte déjà ce nom.')) && (await home.isVisible(`${alpha} input`));
  await shot(home, 'bibliotheque-renommer', { width: 1440, height: 900 });
  await home.press(`${alpha} input`, 'Escape');
  const renameCancelled = (await home.textContent(`${alpha} h2`)) === 'Alpha' && (await alphaName()) === 'Alpha';
  await home.click(`${alpha} .rename`);
  await home.fill(`${alpha} input`, 'Zêta');
  await home.press(`${alpha} input`, 'Enter');
  await home.waitForSelector(`${alpha} h2:has-text("Zêta")`, { timeout: 5000 });
  check('CA-22 crayon : nom déjà pris signalé, Échap annule, Entrée renomme l\'encart, la base et le filtre', renameRefused && renameCancelled
    && (await alphaName()) === 'Zêta' && (await home.locator('#filter-category .name').allTextContents()).includes('Zêta')
    && (await panels())[3][0] === 'Zêta' && (await home.locator('.library-panel:not([data-category]) .rename').count()) === 0);
  await home.click(`${alpha} .rename`);
  await home.fill(`${alpha} input`, 'Alpha');
  await home.click(`${alpha} button[type=submit]`);
  await home.waitForSelector(`${alpha} h2:has-text("Alpha")`, { timeout: 5000 });
  const renamedRow = `#articles .article-row[data-id="${own[1].id}"]`;
  const titleInBase = async () => (await apiCall(popup, 'GET', `/cards/${own[1].id}`)).body.card.title;
  const openRename = async () => {
    await home.click(`${renamedRow} .menu > summary`);
    await home.click(`${renamedRow} .rename-card`);
  };
  const oldTitle = await titleInBase();
  await openRename();
  await home.fill('.rename-dialog input', 'Sans suite');
  await home.press('.rename-dialog input', 'Escape');
  const untouched = (await titleInBase()) === oldTitle;
  await openRename();
  await home.fill('.rename-dialog input', 'Titre choisi');
  await home.press('.rename-dialog input', 'Enter');
  await home.waitForSelector(`${renamedRow} .article-title:has-text("Titre choisi")`, { timeout: 5000 });
  check('CA-37 « Renommer » : Échap ne change rien, Entrée change le titre affiché et en base', untouched && (await titleInBase()) === 'Titre choisi');
  await openRename();
  await home.fill('.rename-dialog input', oldTitle);
  await home.press('.rename-dialog input', 'Enter');
  await home.waitForSelector('.rename-dialog', { state: 'detached', timeout: 5000 });
  await home.setViewportSize({ width: 1280, height: 720 });
  // Création d'une catégorie depuis la bibliothèque, puis suppression pour la suite du parcours.
  await home.click('#new-category');
  await home.fill('#new-category-name', 'Alpha');
  await home.press('#new-category-name', 'Enter');
  const createRefused = (await statusIs(home, 'Une catégorie porte déjà ce nom.')) && (await home.isVisible('#new-category-form'));
  await home.fill('#new-category-name', 'Voyages');
  await home.press('#new-category-name', 'Enter');
  await home.waitForSelector('#articles .library-panel h2:has-text("Voyages")', { timeout: 5000 });
  const voyages = (await apiCall(popup, 'GET', '/categories')).body.categories.find((c) => c.name === 'Voyages');
  check('CA-28 nouvelle catégorie depuis la bibliothèque : doublon signalé, encart ajouté, en base aussi', createRefused && Boolean(voyages) && (await home.isHidden('#new-category-form')));
  await apiCall(popup, 'DELETE', `/categories/${voyages.id}`);
  // Déplacement d'un article depuis son menu « ⋮ ».
  const movedRow = `#articles .article-row[data-id="${own[3].id}"]`;
  await home.click(`${movedRow} .menu > summary`);
  const listFolded = await home.isHidden(`${movedRow} .move-list`);
  await home.click(`${movedRow} .move-group > summary`);
  await home.click(`${movedRow} .move:has-text("Delta")`);
  await home.waitForSelector(`#articles .library-panel[data-category="${cats[3].id}"] .article-row[data-id="${own[3].id}"]`, { timeout: 5000 });
  check('CA-27 « Déplacer vers » : article rangé dans la catégorie choisie, en base aussi',
    listFolded && (await apiCall(popup, 'GET', `/cards/${own[3].id}`)).body.card.category_id === cats[3].id && (await statusIs(home, 'Article déplacé vers « Delta ».')));
  // Ajout par adresse : localhost est déjà autorisé, donc sans question du navigateur.
  const tabsBefore = context.pages().length;
  await home.click('.add-article');
  await home.fill('#add-url', 'http://localhost:8081/2026/index-postgresql');
  await home.click('#add-form button[type=submit]');
  await home.waitForFunction(() => document.getElementById('add-status').textContent.startsWith('Article enregistré'), null, { timeout: 15_000 });
  const added = (await apiCall(popup, 'GET', '/cards')).body.cards.find((c) => c.url === 'http://localhost:8081/2026/index-postgresql');
  const addedContent = (await apiCall(popup, 'GET', `/cards/${added?.id}`)).body.card?.content ?? '';
  await home.waitForTimeout(300);
  const tabClosed = context.pages().length === tabsBefore;
  await home.fill('#add-url', 'http://localhost:8081/2026/index-postgresql');
  await home.click('#add-form button[type=submit]');
  const duplicate = await home.waitForFunction(() => document.getElementById('add-status').textContent.includes('déjà'), null, { timeout: 15_000 }).then(() => true, () => false);
  check('B-12 CA-12 ajout par adresse : page lue et enregistrée, onglet refermé, doublon signalé',
    added?.title === 'Comprendre les index PostgreSQL' && addedContent.includes('Un index B-tree accélère') && tabClosed && duplicate);
  await home.click('#add-close');
  await home.waitForFunction((cid) => document.querySelector(`#articles .article-row[data-id="${cid}"]`), added.id, { timeout: 5000 });

  const settings = await open(id, 'options');
  await settings.waitForSelector('#settings-categories li', { timeout: 5000 });
  const names = () => settings.$$eval('#settings-categories .name', (els) => els.map((el) => el.textContent).join('|'));
  await settings.click('#new-category');
  const creating = (await settings.textContent('#category-dialog-title')) === 'Nouvelle catégorie' && (await settings.textContent('#category-dialog-save')) === 'Créer'
    && (await settings.inputValue('#category-dialog-name')) === '';
  await settings.fill('#category-dialog-name', 'Zeta');
  await settings.click('#category-dialog-swatches button[value="#0e7c86"]');
  await settings.click('#category-dialog-icons input[value=rocket]');
  await shot(settings, 'nouvelle-categorie', { width: 1280, height: 900 });
  await settings.click('#category-dialog-save');
  await settings.waitForSelector('#settings-categories li:has-text("Zeta")', { timeout: 5000 });
  const zeta = (await apiCall(popup, 'GET', '/categories')).body.categories.find((c) => c.name === 'Zeta');
  const zetaIcon = await settings.evaluate(async (cid) => Object.entries(await chrome.storage.local.get(null)).some(([key, value]) => key.startsWith('category-icons:') && value[cid] === 'rocket'), zeta.id);
  check('CA-25 paramètres : nouvelle catégorie dans la même fenêtre, avec la couleur et l\'icône choisies', creating && zeta.color === '#0e7c86' && zetaIcon);
  await settings.click('#settings-categories li:has-text("Zeta") .edit');
  check('CA-32 fenêtre de catégorie : « Enregistrer » à gauche, « Annuler » à droite, même taille, texte non coupé', await settings.$$eval('#category-dialog .pair button', (buttons) => {
    const [a, b] = buttons.map((button) => button.getBoundingClientRect());
    return buttons.map((button) => button.textContent).join() === 'Enregistrer,Annuler' && a.right <= b.left && Math.abs(a.width - b.width) < 1 && a.height === b.height
      && buttons.every((button) => button.scrollWidth <= button.clientWidth);
  }));
  await settings.fill('#category-dialog-name', 'Alpha');
  await settings.click('#category-dialog button[type=submit]');
  const nameTaken = await settings.waitForFunction(() => document.getElementById('category-dialog-error').textContent === 'Une catégorie porte déjà ce nom.', null, { timeout: 5000 }).then(() => true, () => false);
  await settings.fill('#category-dialog-name', 'Omega');
  await settings.click('#category-dialog button[type=submit]');
  await settings.waitForSelector('#settings-categories li:has-text("Omega")', { timeout: 5000 });
  const renamed = await names();
  await settings.click('#settings-categories li:has-text("Omega") .delete');
  await settings.click('.confirm-dialog .danger-confirm');
  await settings.waitForSelector('#settings-categories li:has-text("Omega")', { state: 'detached', timeout: 5000 });
  check('B-12 CA-14 catégories dans les paramètres : créer, nom déjà pris, renommer, supprimer',
    nameTaken && renamed === 'Alpha|Bêta|Delta|Gamma|Omega' && (await names()) === 'Alpha|Bêta|Delta|Gamma');

  // CA-33 : interrupteur clair ou sombre, suivi par les onglets déjà ouverts et conservé.
  const theme = (tab) => tab.evaluate(() => [document.documentElement.dataset.theme, getComputedStyle(document.querySelector('.panel, #board, main')).colorScheme].join());
  const themes = [await theme(settings)];
  await settings.click('#theme-dark');
  themes.push(await theme(settings));
  const followed = await home.waitForFunction(() => document.documentElement.dataset.theme === 'dark', null, { timeout: 5000 }).then(() => true, () => false);
  await settings.reload();
  await settings.waitForSelector('#settings-categories li', { timeout: 5000 });
  themes.push(await theme(settings), String(await settings.isChecked('#theme-dark')));
  await shot(settings, 'parametres-sombre');
  await settings.click('#theme-dark');
  themes.push(await theme(settings));
  check('CA-33 mode sombre : effet immédiat, autres onglets compris, conservé au rechargement, retour au clair',
    followed && themes.join(' ') === 'light,light dark,dark dark,dark true light,light');

  // CA-34 : encart « Serveur ». Le rôle est simulé dans la réponse de /me : l'API ne permet pas de se donner ce rôle.
  const memberHidden = await settings.isHidden('#server-section');
  const { body: account } = await apiCall(popup, 'GET', '/me');
  const reopen = async () => { await settings.reload(); await settings.waitForTimeout(800); return settings.isVisible('#server-section'); };
  const cut = (route) => route.abort('connectionrefused'); // comme un serveur arrêté
  await settings.route('**/health', cut);
  await settings.route('**/me', cut);
  const memberOffline = await reopen();
  await settings.unroute('**/health');
  await settings.unroute('**/me');
  await settings.route('**/me', (route) => route.fulfill({ json: { user: { ...account.user, is_admin: true } } }));
  const adminVisible = await reopen();
  check('CA-34 encart « Serveur » : masqué pour un compte simple, même serveur arrêté ; visible pour un admin', memberHidden && !memberOffline && adminVisible);
  check('paramètres CA-25 : URL de l\'API repliée', await settings.isHidden('#api-url'));
  await settings.click('#api-details summary');
  await settings.click('#test-api');
  check('B-01 options : GET /health via http://localhost:3000', await statusIs(settings, 'API joignable.'));
  await settings.unroute('**/me');
  await settings.route('**/health', cut);
  await settings.route('**/me', cut);
  check('CA-34 serveur injoignable : un admin garde l\'encart, adresse dépliée', (await reopen()) && (await settings.isVisible('#api-url')));
  await settings.unroute('**/health');
  await settings.unroute('**/me');

  // A-09 : centres d'intérêt du profil, puis recommandations de l'accueil. Les liens viennent de la fausse API.
  if (!realApi) {
    const interests = await open(id, 'options');
    await interests.waitForSelector('#interest-empty:not([hidden])', { timeout: 5000 });
    const recoHome = await open(id, 'home');
    await recoHome.waitForSelector('#reco-setup:not([hidden])', { timeout: 5000 });
    check('A-09 CA-14 sans centre d\'intérêt : l\'encart de l\'accueil mène aux paramètres', (await recoHome.getAttribute('#reco-setup a', 'href')) === 'options.html#interests');
    const addInterest = async (name, frequency) => {
      await interests.fill('#interest-name', name);
      await interests.selectOption('#interest-frequency', frequency);
      await interests.click('#interest-form button');
    };
    const interestSays = (text) => interests.waitForFunction((t) => document.getElementById('interest-status').textContent.startsWith(t), text, { timeout: 5000 }).then(() => true, () => false);
    await addInterest('PostgreSQL', 'weekly');
    const interestAdded = await interestSays('« PostgreSQL » ajouté à vos centres');
    await addInterest('postgresql', 'daily');
    const interestTwice = await interestSays("Vous avez déjà ce centre d'intérêt.");
    await interests.selectOption('#interest-list select', 'daily');
    const interestChanged = await interestSays('Fréquence enregistrée.');
    const [interest] = (await apiCall(popup, 'GET', '/preferences')).body.preferences;
    check('A-09 CA-13 paramètres : centre d\'intérêt ajouté, doublon signalé, fréquence changée en base',
      interestAdded && interestTwice && interestChanged && interest.name === 'PostgreSQL' && interest.frequency === 'daily' && (await interests.$$('#interest-list li')).length === 1);
    const languagePage = await open(id, 'options');
    await languagePage.waitForSelector('#language-choices input:checked', { state: 'attached', timeout: 5000 });
    const languageShown = () => languagePage.$eval('#language-choices input:checked', (e) => e.value);
    const firstLanguage = await languageShown();
    await languagePage.check('#language-choices input[value=en]');
    const languageSaid = await languagePage.waitForFunction(() => document.getElementById('language-status').textContent === 'Les prochains résumés et cours seront écrits en anglais.', null, { timeout: 5000 }).then(() => true, () => false);
    await languagePage.reload();
    await languagePage.waitForSelector('#language-choices input:checked', { state: 'attached', timeout: 5000 });
    check('génération CA-36 paramètres : français par défaut ; une autre langue est enregistrée aussitôt et conservée', firstLanguage === 'fr' && languageSaid
      && (await languageShown()) === 'en' && (await apiCall(popup, 'GET', '/me/language')).body.language === 'en');
    await languagePage.close();
    await shot(interests, 'parametres-interets', { width: 1280, height: 1100 });

    await recoHome.reload();
    await recoHome.waitForSelector('#reco-loading:not([hidden])', { timeout: 5000 });
    const usable = await recoHome.isVisible('#queue');
    await recoHome.waitForSelector('#reco-list .reco', { timeout: 5000 });
    const proposals = () => recoHome.$$eval('.reco', (els) => els.map((e) => [e.querySelector('.reco-title').textContent, e.querySelector('.tag.kind').textContent, e.querySelector('.reco-subject').textContent, e.querySelector('.reco-reason').textContent]));
    const firstProposals = await proposals();
    check('A-09 CA-14 accueil : attente sans bloquer, puis 3 propositions avec type, sujet et raison, en texte seul',
      usable && (await recoHome.isHidden('#reco-loading')) && JSON.stringify(firstProposals) === JSON.stringify([
        ['Proposition 1 <b>sur</b> PostgreSQL', 'Article', 'PostgreSQL', 'Raison 1.'],
        ['Proposition 2 <b>sur</b> PostgreSQL', 'Vidéo', 'PostgreSQL', 'Raison 2.'],
        ['Proposition 3 <b>sur</b> PostgreSQL', 'Post', 'PostgreSQL', 'Raison 3.']])
      && (await recoHome.getAttribute('.reco-title', 'href')) === `http://localhost:8081/reco/${interest.id}-1`);
    await shot(recoHome, 'accueil-recommandations', { width: 1512, height: 1000 });
    const slide = () => recoHome.$$eval('#reco-list .reco', (els) => els.map((e) => e.checkVisibility()));
    const dots = () => recoHome.$$eval('#reco-dots button', (els) => els.map((e) => e.getAttribute('aria-current') === 'true'));
    const first = JSON.stringify([await slide(), await dots()]);
    await recoHome.click('#reco-dots button:nth-child(3)');
    const third = JSON.stringify([await slide(), await dots()]);
    await recoHome.click('#reco-dots button:nth-child(1)');
    check('A-09 CA-19 carrousel : une proposition à la fois, un point par proposition', first === JSON.stringify([[true, false, false], [true, false, false]])
      && third === JSON.stringify([[false, false, true], [false, false, true]]));
    const currentDot = async () => (await dots()).indexOf(true);
    await recoHome.mouse.move(2, 2);
    const moved = await recoHome.waitForFunction(() => document.querySelector('#reco-dots button:nth-child(2)').getAttribute('aria-current') === 'true', null, { timeout: 8000 }).then(() => true, () => false);
    await recoHome.hover('#reco-title');
    await recoHome.waitForTimeout(7000);
    check('A-09 CA-19 carrousel : défile seul, arrêté sous la souris', moved && (await currentDot()) === 1);
    const nth = async (n, action) => {
      if (await recoHome.isVisible(`#reco-dots button:nth-child(${n})`)) await recoHome.click(`#reco-dots button:nth-child(${n})`);
      await recoHome.click(`.reco:nth-child(${n}) [data-action=${action}]`);
    };
    const left = (n) => recoHome.waitForFunction((count) => document.querySelectorAll('.reco').length === count && !document.querySelector('.reco .generating'), n, { timeout: 20_000 }).then(() => true, () => false);
    await nth(2, 'dismiss');
    await recoHome.click('.confirm-dialog .danger-confirm');
    await left(2);
    const calls = [];
    recoHome.on('request', (r) => { if (r.url().endsWith('/recommendations/refresh')) calls.push(r.url()); });
    await recoHome.reload();
    await recoHome.waitForSelector('#reco-list .reco', { timeout: 5000 });
    await recoHome.waitForTimeout(300);
    check('A-09 CA-16 supprimer : rien ne remplace la proposition et l\'IA n\'est pas appelée, même après rechargement',
      (await proposals()).map((p) => p[3]).join() === 'Raison 1.,Raison 3.' && calls.length === 0);
    const pickCategory = async (name) => {
      if (await recoHome.isVisible('#reco-dots button:nth-child(1)')) await recoHome.click('#reco-dots button:nth-child(1)');
      await recoHome.click('.reco:nth-child(1) .category-picker > summary');
      await recoHome.click(`.reco:nth-child(1) .category-option:has-text("${name}")`);
      await recoHome.waitForSelector('.reco:nth-child(1) [data-action=course]:not([disabled])', { timeout: 5000 });
    };
    const blockedWithout = (await recoHome.isDisabled('.reco:nth-child(1) [data-action=course]')) && (await recoHome.isDisabled('.reco:nth-child(1) [data-action=summary]'))
      && (await recoHome.isEnabled('.reco:nth-child(1) [data-action=keep]'));
    await pickCategory('Delta');
    await nth(1, 'course');
    await recoHome.click('.level-cancel');
    await recoHome.waitForTimeout(300);
    const nothingSaved = !(await apiCall(popup, 'GET', '/cards')).body.cards.some((c) => c.url.includes('/reco/'));
    await nth(1, 'keep');
    const keptLeft = await left(1);
    const cardAt = async (n) => (await apiCall(popup, 'GET', '/cards')).body.cards.find((c) => c.url.endsWith(`/reco/${interest.id}-${n}`));
    const kept = await cardAt(1);
    const inQueue = Boolean(kept) && (await recoHome.waitForSelector(`#queue .article-row[data-id="${kept.id}"]`, { timeout: 5000 }).then(() => true, () => false)); // le fil se relit juste après
    check(`A-09 CA-15 garder : page lue, ajoutée au fil d'attente sans rechargement ; niveau annulé, rien d'enregistré${nothingSaved && keptLeft && inQueue ? '' : ` (${[nothingSaved, keptLeft, inQueue]})`}`, nothingSaved && keptLeft && inQueue);
    await pickCategory('Alpha');
    await nth(1, 'summary');
    const lengthAsked = (await recoHome.$eval('.length-choices input:checked', (e) => e.value)) === 'short';
    await recoHome.check('.length-choices input[value=detailed]');
    await shot(recoHome, 'choix-resume', { width: 1280, height: 900 });
    await recoHome.click('.level-choice[value=expert]');
    const summaryLeft = (await left(0)) && (await recoHome.isVisible('#reco-empty'));
    const summarized = await cardAt(3);
    const made = (await apiCall(popup, 'GET', `/generations?card_id=${summarized?.id}`)).body.generations ?? [];
    check('A-09 CA-15 résumé : page enregistrée, résumé à la longueur et au niveau choisis, proposition retirée',
      lengthAsked && summaryLeft && summarized.kind === 'post' && made.length === 1 && made[0].kind === 'summary' && made[0].title.endsWith('(détaillé, niveau expert)') && (await statusIs(recoHome, 'Résumé prêt. Ouvrir')));
    await apiCall(popup, 'PUT', '/me/language', { language: 'es' });
    const reading = await open(id, 'generation', `?id=${made[0].id}`);
    await reading.waitForSelector('#change:not([hidden])', { timeout: 5000 });
    const otherLanguage = (await reading.getAttribute('#generation', 'lang')) === 'en' && (await reading.isEnabled('#change-submit'))
      && (await reading.textContent('#change-language')).startsWith('Le texte sera écrit en espagnol')
      && (await reading.getAttribute('#change-language a', 'href')) === 'options.html#language';
    await reading.click('#change-submit');
    await reading.waitForURL((url) => Number(url.searchParams.get('id')) !== made[0].id, { timeout: 20_000 });
    await reading.waitForSelector('#change:not([hidden])', { timeout: 5000 });
    check('génération CA-36 lecture : même type et même niveau, dans la nouvelle langue des paramètres', otherLanguage
      && (await reading.getAttribute('#generation', 'lang')) === 'es' && (await reading.isDisabled('#change-submit')));
    await reading.close();
    await apiCall(popup, 'PUT', '/me/language', { language: 'fr' });
    await recoHome.setViewportSize({ width: 1280, height: 380 }); // assez bas pour que la page compacte doive défiler
    await recoHome.click('#reco-edit');
    await recoHome.waitForSelector('#interest-list li', { timeout: 5000 });
    await recoHome.waitForTimeout(300);
    check('A-09 CA-14 accueil : « Mes centres d\'intérêt » ouvre les paramètres sur cet encart', await recoHome.$eval('#interests', (e) => { const { top } = e.getBoundingClientRect(); return top >= 0 && top < innerHeight / 2; }));
    check('A-09 CA-18 catégorie exigée pour générer, enregistrée avec l\'article gardé ou résumé', blockedWithout
      && kept.category_id === cats[3].id && summarized.category_id === cats[0].id);
    await interests.click('#interest-list .danger');
    await interests.click('.confirm-dialog .danger-confirm');
    check('A-09 CA-4 supprimer un centre d\'intérêt : ses propositions disparaissent', (await interestSays('« PostgreSQL » supprimé.'))
      && (await apiCall(popup, 'GET', '/recommendations')).body.recommendations.length === 0);
    for (const c of [kept, summarized]) await apiCall(popup, 'DELETE', `/cards/${c.id}`);
    await recoHome.close();
    await interests.close();
  }

  const profile = await open(id, 'profile');
  await profile.waitForSelector('#content:not([hidden])', { timeout: 5000 });
  check('B-12 CA-15 profil : prénom, nom et email du compte dans des champs préremplis', (await profile.inputValue('#profile-first-name')) === 'Zoé'
    && (await profile.inputValue('#profile-last-name')) === 'Petit' && (await profile.inputValue('#profile-email')).startsWith('zoe.')
    && (await profile.textContent('#profile-since')) !== '');

  // B-13 : navigation, modification du profil, mot de passe, suppression du compte
  const nav = await profile.evaluate(() => {
    const top = (s) => document.querySelector(s).getBoundingClientRect();
    return { whiteboardBottom: top('#app-nav > .nav-list li:last-child').bottom, settingsTop: top('.nav-settings a').top, settingsBottom: top('.nav-settings a').bottom, accountTop: top('.account').top };
  });
  check('B-13 CA-1 navigation : Paramètres sous Whiteboard et juste au-dessus du compte',
    nav.whiteboardBottom <= nav.settingsTop && nav.settingsBottom <= nav.accountTop && nav.accountTop - nav.settingsBottom < 40);
  const say = (selector, text, timeout = 5000) => profile.waitForFunction(([s, t]) => document.querySelector(s)?.textContent === t, [selector, text], { timeout }).then(() => true, () => false);
  const me = async () => (await apiCall(popup, 'GET', '/me')).body.user;
  const navName = () => profile.textContent('#app-nav .account strong');
  const zoeEmail = await profile.inputValue('#profile-email');

  await profile.click('#profile-save');
  check('B-13 CA-16 profil sans modification : rien n\'est envoyé', await say('#profile-status', 'Aucune modification à enregistrer.'));
  await profile.fill('#profile-first-name', 'Zoélie');
  await profile.click('#profile-save');
  check('B-13 CA-16 prénom modifié : message, API et navigation à jour, sans mot de passe',
    await say('#profile-status', 'Modifications enregistrées.') && (await me()).first_name === 'Zoélie' && (await navName()) === 'Zoélie Petit');
  await profile.fill('#profile-first-name', 'Autre');
  await profile.fill('#profile-email', 'autre@exemple.fr');
  const rowShown = await profile.isVisible('#profile-password-row');
  await profile.click('#profile-cancel');
  check('B-13 CA-16 changer l\'email demande le mot de passe ; Annuler remet les valeurs du compte',
    rowShown && (await profile.isHidden('#profile-password-row')) && (await profile.inputValue('#profile-first-name')) === 'Zoélie'
    && (await profile.inputValue('#profile-email')) === zoeEmail);
  const newEmail = zoeEmail.replace('zoe.', 'zoe.nouveau.');
  await profile.fill('#profile-email', newEmail);
  await profile.fill('#profile-current-password', 'faux-mot-de-passe');
  await profile.click('#profile-save');
  const stillLogged = (await popup.evaluate(() => chrome.storage.local.get('token'))).token !== undefined;
  check('B-13 CA-17 mot de passe faux : message sous le formulaire, toujours connecté, email inchangé',
    await say('#profile-status', 'Mot de passe actuel incorrect') && stillLogged && (await me()).email === zoeEmail);
  await profile.fill('#profile-current-password', 'au-moins-8');
  await profile.click('#profile-save');
  check('B-13 CA-16 email modifié avec le bon mot de passe', await say('#profile-status', 'Modifications enregistrées.')
    && (await me()).email === newEmail && (await profile.isHidden('#profile-password-row')) && (await profile.inputValue('#profile-current-password')) === '');
  await profile.fill('#profile-email', 'ana@');
  await profile.evaluate(() => document.getElementById('profile-form').noValidate = true);
  await profile.fill('#profile-current-password', 'au-moins-8');
  await profile.click('#profile-save');
  check('B-13 CA-17 email invalide : « Champs à corriger : email »', await say('#profile-status', 'Champs à corriger : email') && (await me()).email === newEmail);
  await profile.click('#profile-cancel');

  await profile.click('#password-open');
  const stacked = await profile.evaluate(() => {
    const boxes = ['password-current', 'password-new', 'password-confirm'].map((id) => document.getElementById(id).getBoundingClientRect());
    return document.getElementById('password-dialog').matches(':modal') && boxes.every((b, i) => i === 0 || (b.top >= boxes[i - 1].bottom && b.left === boxes[0].left && b.width === boxes[0].width));
  });
  check('CA-35 fenêtre centrée dans la zone de contenu, hors navigation', await profile.evaluate(() => {
    const [box, area] = ['#password-dialog', '.shell'].map((selector) => document.querySelector(selector).getBoundingClientRect());
    return Math.abs((box.left + box.right) / 2 - (area.left + area.right) / 2) < 1;
  }));
  await profile.fill('#password-new', 'a-oublier');
  await profile.click('#password-cancel');
  const closed = (await profile.isHidden('#password-dialog')) && (await profile.inputValue('#password-new')) === '';
  check('B-13 CA-18 mot de passe : fenêtre, trois champs l\'un sous l\'autre ; « Annuler » referme et vide', stacked && closed);
  await profile.click('#password-open');
  check('B-13 CA-20 profil : œil sur le mot de passe actuel', await eyeWorks(profile, '#password-current'));
  await profile.fill('#password-current', 'au-moins-8');
  await profile.fill('#password-new', 'nouveau-mot-2');
  await profile.fill('#password-confirm', 'autre-mot-de-passe');
  await profile.click('#password-form button[type=submit]');
  const loginWith = (password) => popup.evaluate(async ([email, password]) => (await fetch('http://localhost:3000/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).status, [newEmail, password]);
  check('B-13 CA-18 confirmation différente : refusée avant tout envoi, ancien mot de passe valable',
    await say('#password-status', 'La confirmation ne correspond pas au nouveau mot de passe') && (await loginWith('au-moins-8')) === 200);
  await profile.fill('#password-confirm', 'nouveau-mot-2');
  await profile.click('#password-form button[type=submit]');
  check('B-13 CA-18 mot de passe changé : message, champs vidés, nouveau valable, ancien refusé',
    await say('#profile-status', 'Mot de passe modifié.') && (await profile.isHidden('#password-dialog')) && (await profile.inputValue('#password-new')) === ''
    && (await loginWith('nouveau-mot-2')) === 200 && (await loginWith('au-moins-8')) === 401);

  // Suppression : un compte jetable, pour garder celui des étapes suivantes
  const zoeToken = (await popup.evaluate(() => chrome.storage.local.get('token'))).token;
  const jules = await popup.evaluate(async () => {
    const post = (path, body) => fetch(`http://localhost:3000${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
    const email = `jules.${Date.now()}@exemple.fr`;
    await post('/auth/register', { first_name: 'Jules', last_name: 'Jetable', email, password: 'au-moins-8' });
    const { token } = await post('/auth/login', { email, password: 'au-moins-8' });
    await chrome.storage.local.set({ token, apiUrl: 'http://localhost:3000' });
    return { email };
  });
  await apiCall(popup, 'POST', '/cards', { url: 'http://localhost:8081/jetable', title: 'Jetable', kind: 'article', content: 'Texte' });
  const doomed = await open(id, 'profile');
  await doomed.waitForSelector('#content:not([hidden])', { timeout: 5000 });
  const doomedSay = (text) => doomed.waitForFunction((t) => document.getElementById('delete-status')?.textContent === t, text, { timeout: 5000 }).then(() => true, () => false);
  const startHidden = await doomed.isHidden('#delete-form');
  await doomed.click('#delete-open');
  await doomed.fill('#delete-password', 'faux-mot-de-passe');
  await doomed.click('#delete-form button[type=submit]');
  const refused = await doomedSay('Mot de passe actuel incorrect') && (await apiCall(popup, 'GET', '/me')).status === 200;
  await doomed.click('#delete-cancel');
  check('B-13 CA-19 suppression : confirmation demandée, mot de passe faux refusé, Annuler referme',
    startHidden && refused && (await doomed.isHidden('#delete-form')) && (await doomed.isVisible('#delete-open')) && (await doomed.inputValue('#delete-password')) === '');
  await doomed.click('#delete-open');
  check('B-13 CA-20 suppression : œil sur le mot de passe', await eyeWorks(doomed, '#delete-password'));
  await doomed.fill('#delete-password', 'au-moins-8');
  await doomed.click('#delete-form button[type=submit]');
  await doomed.waitForSelector('#logged-out:not([hidden])', { timeout: 5000 });
  const afterToken = (await popup.evaluate(() => chrome.storage.local.get('token'))).token;
  const loginAgain = await popup.evaluate(async (email) => (await fetch('http://localhost:3000/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'au-moins-8' }) })).status, jules.email);
  check('B-13 CA-19 compte supprimé : message, jeton effacé, connexion impossible',
    (await doomed.textContent('#logged-out')).startsWith('Votre compte a été supprimé') && afterToken === undefined && loginAgain === 401 && (await doomed.isHidden('#content')));
  await popup.evaluate((t) => chrome.storage.local.set({ token: t }), zoeToken);
  await profile.goto(`chrome-extension://${id}/profile.html`); // la déconnexion l'avait mené à la page de connexion
  await profile.waitForSelector('#content:not([hidden])', { timeout: 5000 });

  // Jeton refusé par l'API (expiré, révoqué…) : le prochain appel efface le jeton.
  await popup.evaluate(() => chrome.storage.local.set({ token: 'factice-999' }));
  const reopened = await open(id, 'popup');
  await reopened.waitForSelector('#login-view:not([hidden])', { timeout: 5000 }).catch(() => {});
  const token = await reopened.evaluate(() => chrome.storage.local.get('token'));
  check('B-02 CA-10 401 sur /me → jeton effacé, formulaires', (await reopened.isVisible('#login-form')) && !('token' in token));
  await options.waitForSelector('#llm-logged-out:not([hidden])', { timeout: 5000 }).catch(() => {});
  check('B-11 déconnecté : la page d\'options invite à se connecter', (await options.isHidden('#llm-panel')));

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
