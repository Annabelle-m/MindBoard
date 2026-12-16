// Exécution du code d'un exercice (spec docs/specs/cours.md, CA-18) : QuickJS pour le JavaScript, SQLite pour le SQL,
// tous deux en WebAssembly et livrés avec l'extension. Le code de l'élève n'y voit que ce qu'on lui donne :
// pas de réseau, pas de page, pas de chrome.*, pas de jeton.
import variant from '@jitl/quickjs-wasmfile-release-sync';
import { newQuickJSWASMModuleFromVariant, newVariant, type QuickJSContext, type QuickJSHandle } from 'quickjs-emscripten-core';
import initSqlJs, { type Database } from 'sql.js';
import { TIME_LIMIT_MS, type RunResult } from './limits';

/** Limite de l'API pour le résultat d'une exécution. */
const MAX_OUTPUT = 10_000;
const MEMORY_LIMIT = 64 * 1024 * 1024;
const MAX_ROWS = 50;

const limited = (text: string) => (text.length > MAX_OUTPUT ? `${text.slice(0, MAX_OUTPUT - 20)}\n… (résultat coupé)` : text);

export async function runJavaScript(code: string, wasm: ArrayBuffer): Promise<RunResult> {
  const quickjs = await newQuickJSWASMModuleFromVariant(newVariant(variant, { wasmBinary: wasm }));
  const runtime = quickjs.newRuntime();
  const deadline = Date.now() + TIME_LIMIT_MS;
  runtime.setMemoryLimit(MEMORY_LIMIT);
  runtime.setMaxStackSize(512 * 1024);
  runtime.setInterruptHandler(() => Date.now() > deadline);
  const vm = runtime.newContext();
  const lines: string[] = [];
  let size = 0;
  const print = (...values: QuickJSHandle[]) => {
    if (size > MAX_OUTPUT) return; // une boucle de console.log ne remplit pas la mémoire
    const line = values.map((value) => show(vm, value)).join(' ');
    size += line.length + 1;
    lines.push(line);
  };
  const consoleObject = vm.newObject();
  for (const name of ['log', 'info', 'warn', 'error', 'debug']) {
    vm.newFunction(name, print).consume((fn) => vm.setProp(consoleObject, name, fn));
  }
  vm.setProp(vm.global, 'console', consoleObject);
  consoleObject.dispose();

  const result = vm.evalCode(code, 'exercice.js');
  // Les promesses du code (async, await, then) s'exécutent après lui
  const jobs = result.error ? undefined : runtime.executePendingJobs();
  const failure = result.error ?? jobs?.error;
  if (failure) {
    lines.push(Date.now() > deadline ? `Arrêté : le code tourne depuis plus de ${TIME_LIMIT_MS / 1000} secondes.` : errorText(vm.dump(failure)));
  } else if (lines.length === 0 && !result.error && vm.typeof(result.value) !== 'undefined') {
    lines.push(show(vm, result.value)); // sans console.log, montre la valeur de la dernière ligne
  }
  // La machine virtuelle est jetée avec le worker : inutile de la libérer objet par objet
  return { ok: !failure, output: limited(lines.join('\n')) };
}

function show(vm: QuickJSContext, handle: QuickJSHandle): string {
  const type = vm.typeof(handle);
  if (type === 'string') return vm.getString(handle);
  if (type === 'function') return '[fonction]';
  const value = vm.dump(handle);
  if (type !== 'object' || value === null) return String(value);
  if (typeof value?.name === 'string' && typeof value?.message === 'string' && 'stack' in value) return errorText(value);
  try {
    return JSON.stringify(value, (_, inner) => (typeof inner === 'bigint' ? `${inner}n` : inner), 2) ?? String(value);
  } catch {
    return '[objet]';
  }
}

function errorText(error: unknown): string {
  const { name, message } = (error ?? {}) as { name?: string; message?: string };
  return message === undefined ? String(error) : `${name ?? 'Erreur'} : ${message}`;
}

export async function runSql(code: string, setup: string, wasm: ArrayBuffer): Promise<RunResult> {
  const SQL = await initSqlJs({ wasmBinary: wasm });
  const db = new SQL.Database();
  try {
    if (setup.trim()) {
      try {
        db.exec(setup);
      } catch (e) {
        return { ok: false, output: `Les tables de l'exercice n'ont pas pu être préparées : ${(e as Error).message}` };
      }
    }
    const results = db.exec(code);
    const parts = results.map(({ columns, values }) => table(columns, values));
    if (results.length === 0) parts.push('Requête exécutée, sans résultat à afficher.', ...tables(db)); // UPDATE, INSERT… : montre l'effet
    return { ok: true, output: limited(parts.join('\n\n')) };
  } catch (e) {
    return { ok: false, output: limited(`Erreur SQL : ${(e as Error).message}`) };
  } finally {
    db.close();
  }
}

/** Contenu des tables après une modification, 4 au plus. */
function tables(db: Database): string[] {
  const names = db.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY rootpage LIMIT 4")[0]?.values.flat().map(String) ?? [];
  return names.map((name) => {
    const [result] = db.exec(`SELECT * FROM "${name.replaceAll('"', '""')}" LIMIT ${MAX_ROWS + 1}`);
    return `Table ${name} :\n${result ? table(result.columns, result.values) : '(vide)'}`;
  });
}

/** Tableau en texte, colonnes alignées. */
function table(columns: string[], rows: unknown[][]): string {
  const shown = rows.slice(0, MAX_ROWS).map((row) => row.map((value) => (value === null ? 'NULL' : value instanceof Uint8Array ? '[binaire]' : String(value))));
  const widths = columns.map((name, i) => Math.max(name.length, ...shown.map((row) => row[i]!.length)));
  const line = (cells: string[]) => cells.map((cell, i) => cell.padEnd(widths[i]!)).join(' | ').trimEnd();
  const count = rows.length > MAX_ROWS ? `(${MAX_ROWS} premières lignes)` : `(${rows.length} ligne${rows.length > 1 ? 's' : ''})`;
  return [line(columns), widths.map((width) => '-'.repeat(width)).join('-+-'), ...shown.map(line), count].join('\n');
}
