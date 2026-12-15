// Vérifie que l'extension se charge sans erreur dans Chromium (B-01, CA-9) :
// service worker démarré, pages popup / whiteboard / options sans erreur, appel réel de GET /health
// vers un faux serveur sans en-têtes CORS sur http://localhost:3000.
// Usage : npm run check:chrome (nécessite le paquet playwright et un Chromium).
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const server = createServer((req, res) => {
  res.writeHead(req.url === '/health' ? 200 : 404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(req.url === '/health' ? { status: 'ok' } : { error: { code: 'NOT_FOUND', message: 'Route inconnue.' } }));
});
await new Promise((ok) => server.listen(3000, '127.0.0.1', ok));

const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'mindboard-')), {
  channel: 'chromium', // nouveau mode headless : seul à charger les extensions
  args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
});
const errors = [];
let failed = false;
const check = (label, ok) => { console.log(`${ok ? 'OK ' : 'ÉCHEC'} ${label}`); failed ||= !ok; };

try {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 10_000 }));
  const id = new URL(worker.url()).host;
  check(`service worker démarré (${worker.url()})`, worker.url().endsWith('/background.js'));

  for (const page of ['popup', 'whiteboard', 'options']) {
    const tab = await context.newPage();
    tab.on('pageerror', (e) => errors.push(`${page}: ${e.message}`));
    tab.on('console', (m) => m.type() === 'error' && errors.push(`${page}: ${m.text()}`));
    await tab.goto(`chrome-extension://${id}/${page}.html`);
    await tab.waitForLoadState('load');
    if (page === 'popup') check('popup sans jeton : écran de connexion', await tab.isVisible('#login-view'));
    if (page === 'whiteboard') check('whiteboard sans jeton : message de connexion', await tab.isVisible('#logged-out'));
    if (page === 'options') {
      check('options : URL par défaut', (await tab.inputValue('#api-url')) === 'http://localhost:3000');
      await tab.click('#test-api');
      await tab.waitForFunction(() => document.getElementById('status')?.textContent !== '');
      check('options : GET /health via http://localhost:3000', (await tab.textContent('#status')) === 'API joignable.');
    }
  }
  check(`aucune erreur dans les pages${errors.length ? ` : ${errors.join(' | ')}` : ''}`, errors.length === 0);
} finally {
  await context.close();
  server.close();
}
process.exit(failed ? 1 : 0);
