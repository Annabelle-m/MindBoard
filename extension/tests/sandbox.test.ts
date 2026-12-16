// Bac à sable des exercices (spec docs/specs/cours.md, CA-18).
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { runJavaScript, runSql } from '../src/sandbox/interpreters';
import { isRunnable } from '../src/lib/sandbox';

const wasm = (path: string) => new Uint8Array(readFileSync(new URL(`../node_modules/${path}`, import.meta.url))).buffer as ArrayBuffer;
const js = (code: string) => runJavaScript(code, wasm('@jitl/quickjs-wasmfile-release-sync/dist/emscripten-module.wasm'));
const sql = (code: string, setup = '') => runSql(code, setup, wasm('sql.js/dist/sql-wasm-browser.wasm'));
const SETUP = "CREATE TABLE clients(id INTEGER, nom TEXT); INSERT INTO clients VALUES (1, 'Ana'), (2, NULL);";

it('JavaScript : console.log, valeur finale, promesses', async () => {
  expect(await js("console.log('a', 1, [1, 2].length, { b: true }); console.log(null, undefined)")).toEqual({ ok: true, output: 'a 1 2 {\n  "b": true\n}\nnull undefined' });
  expect(await js('const f = (x) => (y) => x * y; f(3)(4)')).toEqual({ ok: true, output: '12' });
  expect(await js("(async () => { await null; console.log('après'); })(); console.log('avant')")).toEqual({ ok: true, output: 'avant\naprès' });
});

it('JavaScript : erreur lisible, avec ce qui était déjà affiché', async () => {
  expect(await js("console.log('début'); inconnu()")).toEqual({ ok: false, output: "début\nReferenceError : 'inconnu' is not defined" });
  expect((await js('const = 3')).output).toMatch(/^SyntaxError/);
});

it('JavaScript : ni réseau, ni page, ni chrome, ni système', async () => {
  const names = ['fetch', 'XMLHttpRequest', 'WebSocket', 'chrome', 'browser', 'document', 'window', 'self', 'postMessage', 'importScripts', 'process', 'require', 'localStorage'];
  expect((await js(names.map((n) => `typeof ${n}`).join(' + "," + '))).output).toBe(names.map(() => 'undefined').join());
  expect((await js("import('https://exemple.fr/x.js').catch((e) => console.log('refusé')); 1")).output).not.toContain('function');
  expect((await js("console.log.constructor('return typeof fetch')()")).output).toBe('undefined');
});

it('JavaScript : boucle infinie et mémoire arrêtées', async () => {
  const start = Date.now();
  expect(await js("console.log('début'); while (true) {}")).toEqual({ ok: false, output: 'début\nArrêté : le code tourne depuis plus de 3 secondes.' });
  expect(Date.now() - start).toBeLessThan(4_500);
  expect((await js("let s = 'x'; while (true) s += s;")).ok).toBe(false);
}, 15_000);

it('SQL : résultat en tableau, sur les tables préparées', async () => {
  expect(await sql('SELECT id, nom FROM clients ORDER BY id', SETUP)).toEqual({ ok: true, output: 'id | nom\n---+-----\n1  | Ana\n2  | NULL\n(2 lignes)'.replace('---+-----', '---+-----') });
});

it('SQL : une modification montre son effet', async () => {
  const { ok, output } = await sql("UPDATE clients SET nom = 'Tom' WHERE id = 2", SETUP);
  expect([ok, output]).toEqual([true, expect.stringMatching(/^Requête exécutée[\s\S]*Table clients :\nid \| nom\n[\s\S]*2 {2}\| Tom/)]);
});

it('SQL : erreur lisible', async () => {
  expect(await sql('SELECT * FROM inconnue', SETUP)).toEqual({ ok: false, output: 'Erreur SQL : no such table: inconnue' });
  expect((await sql('SELECT 1', 'CREATE TABLE (')).output).toMatch(/n'ont pas pu être préparées/);
});

it('langages exécutables', () => {
  expect(['sql', 'javascript', 'python', 'constructor', null].map(isRunnable)).toEqual([true, true, false, false, false]);
});
