// Prépare les deux fichiers à envoyer sur addons.mozilla.org, dans extension/paquets/ (ignoré par Git) :
// l'extension construite, et son code source avec les instructions de construction (extension/README.md).
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'paquets');
const run = (command, args, cwd, input) => execFileSync(command, args, { cwd, input, stdio: [input ? 'pipe' : 'ignore', 'pipe', 'inherit'] }).toString();

run(process.execPath, [join(root, 'scripts/build.mjs')], root);
const { version } = JSON.parse(readFileSync(join(root, 'dist/manifest.json'), 'utf8'));
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
run('zip', ['-qr', '-X', join(out, `mindboard-${version}.zip`), '.'], join(root, 'dist'));
// Fichiers connus de Git ou nouveaux, jamais les fichiers ignorés (.env, node_modules).
const sources = run('git', ['ls-files', '--cached', '--others', '--exclude-standard'], root);
run('zip', ['-q', '-X', join(out, `mindboard-${version}-sources.zip`), '-@'], root, sources);
console.log(`Paquets prêts dans ${out}`);
