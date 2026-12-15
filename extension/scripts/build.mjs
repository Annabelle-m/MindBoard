// Build de l'extension : compile les scripts TypeScript avec esbuild et copie les fichiers statiques dans dist/.
// Le dossier dist/ est celui qu'on charge dans Chrome (« Charger l'extension non empaquetée ») ou Firefox.
import { build } from 'esbuild';
import { cpSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

rmSync(dist, { recursive: true, force: true });
cpSync(join(root, 'static'), dist, { recursive: true });
await build({
  entryPoints: {
    background: join(root, 'src/background.ts'),
    popup: join(root, 'src/popup/popup.ts'),
    whiteboard: join(root, 'src/whiteboard/whiteboard.ts'),
    options: join(root, 'src/options/options.ts'),
    generation: join(root, 'src/generation/generation.ts'),
  },
  outdir: dist,
  bundle: true,
  format: 'esm',
  target: ['chrome120', 'firefox128'],
  sourcemap: 'linked',
  logLevel: 'warning',
});
// Script injecté dans les pages : un seul fichier autonome (IIFE), sans import.
await build({
  entryPoints: { 'extract-page': join(root, 'src/content/extract-page.ts') },
  outdir: dist,
  bundle: true,
  format: 'iife',
  target: ['chrome120', 'firefox128'],
  logLevel: 'warning',
});
// esbuild ne dit rien quand tout va bien : on confirme, avec le dossier à choisir dans le navigateur.
if (!existsSync(join(dist, 'manifest.json'))) throw new Error(`Build incomplet : ${join(dist, 'manifest.json')} est absent.`);
console.log(`Extension construite dans ${dist}`);
console.log('Chrome : chrome://extensions > Charger l\'extension non empaquetée > ce dossier.');
console.log('Firefox : about:debugging > Ce Firefox > Charger un module complémentaire temporaire > manifest.json de ce dossier.');
