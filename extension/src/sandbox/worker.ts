// Worker qui exécute le code d'un exercice, une fois, puis est arrêté par la page (lib/sandbox.ts).
import { runJavaScript, runSql } from './interpreters';
import type { RunResult } from './limits';

export interface RunRequest {
  language: 'javascript' | 'sql';
  code: string;
  setup: string;
}

const wasm = async (name: string) => (await fetch(new URL(name, self.location.href))).arrayBuffer();

self.addEventListener('message', async ({ data }: MessageEvent<RunRequest>) => {
  let result: RunResult;
  try {
    const binary = await wasm(data.language === 'sql' ? 'sqlite.wasm' : 'quickjs.wasm');
    self.postMessage('started'); // le temps de chargement ne compte pas dans la limite
    result = data.language === 'sql' ? await runSql(data.code, data.setup, binary) : await runJavaScript(data.code, binary);
  } catch (e) {
    result = { ok: false, output: `Le bac à sable n'a pas pu démarrer : ${(e as Error).message}` };
  }
  self.postMessage(result);
});
