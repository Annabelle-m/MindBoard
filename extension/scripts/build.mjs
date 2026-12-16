// Build de l'extension : compile les scripts TypeScript avec esbuild et copie les fichiers statiques dans dist/.
// Le dossier dist/ est celui qu'on charge dans Chrome (« Charger l'extension non empaquetée ») ou Firefox.
import { build } from 'esbuild';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

rmSync(dist, { recursive: true, force: true });
cpSync(join(root, 'static'), dist, { recursive: true });
// Une seule feuille de style, faite des fichiers de static/css/ (docs/design/) : rien à charger en plusieurs fois.
const STYLES = ['tokens', 'base', 'components', 'popup', 'pages']; // l'ordre compte pour la cascade
writeFileSync(join(dist, 'styles.css'), STYLES.map((name) => readFileSync(join(root, 'static/css', `${name}.css`), 'utf8')).join('\n'));
rmSync(join(dist, 'css'), { recursive: true });
await build({
  entryPoints: {
    background: join(root, 'src/background.ts'),
    popup: join(root, 'src/popup/popup.ts'),
    login: join(root, 'src/login/login.ts'),
    home: join(root, 'src/home/home.ts'),
    library: join(root, 'src/library/library.ts'),
    favorites: join(root, 'src/favorites/favorites.ts'),
    profile: join(root, 'src/profile/profile.ts'),
    admin: join(root, 'src/admin/admin.ts'),
    whiteboard: join(root, 'src/whiteboard/whiteboard.ts'),
    options: join(root, 'src/options/options.ts'),
    generation: join(root, 'src/generation/generation.ts'),
    sandbox: join(root, 'src/sandbox/worker.ts'),
  },
  outdir: dist,
  bundle: true,
  format: 'esm',
  target: ['chrome120', 'firefox128'],
  external: ['fs', 'path', 'crypto', 'node:*'], // branches pour Node de sql.js, jamais atteintes dans un navigateur
  sourcemap: 'linked',
  logLevel: 'warning',
});
// Interpréteurs du bac à sable des exercices : livrés avec l'extension, jamais téléchargés (cours CA-19).
cpSync(join(root, 'node_modules/@jitl/quickjs-wasmfile-release-sync/dist/emscripten-module.wasm'), join(dist, 'quickjs.wasm'));
cpSync(join(root, 'node_modules/sql.js/dist/sql-wasm-browser.wasm'), join(dist, 'sqlite.wasm'));
// Scripts autonomes (IIFE), sans import : celui injecté dans les pages web, et le mode clair ou sombre, exécuté avant l'affichage.
await build({
  entryPoints: { 'extract-page': join(root, 'src/content/extract-page.ts'), theme: join(root, 'src/theme.ts') },
  outdir: dist,
  bundle: true,
  format: 'iife',
  target: ['chrome120', 'firefox128'],
  logLevel: 'warning',
});
