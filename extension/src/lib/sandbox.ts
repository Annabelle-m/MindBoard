// Bac à sable des exercices, vu de la page (spec docs/specs/cours.md, CA-18) : un worker par exécution, arrêté s'il dépasse la limite.
import { TIME_LIMIT_MS, type RunResult } from '../sandbox/limits';

export type { RunResult };
const LOAD_LIMIT_MS = 15_000;

/** Langages que le bac à sable sait exécuter. Les autres sont corrigés à la lecture par l'IA. */
const RUNNABLE: Record<string, 'javascript' | 'sql'> = { javascript: 'javascript', js: 'javascript', sql: 'sql', sqlite: 'sql', postgresql: 'sql' };
export const sandboxLanguage = (language: string | null): 'javascript' | 'sql' | null =>
  language !== null && Object.hasOwn(RUNNABLE, language) ? RUNNABLE[language]! : null;
export const isRunnable = (language: string | null): boolean => sandboxLanguage(language) !== null;

export function runCode(language: string, code: string, setup: string | null): Promise<RunResult> {
  const worker = new Worker('sandbox.js', { type: 'module' });
  return new Promise<RunResult>((resolve) => {
    const stop = (output: string) => resolve({ ok: false, output });
    let timer = setTimeout(() => stop("Le bac à sable n'a pas pu démarrer."), LOAD_LIMIT_MS);
    worker.addEventListener('error', () => stop("Le bac à sable s'est arrêté. Vérifiez votre code, puis réessayez."));
    worker.addEventListener('message', ({ data }: MessageEvent<'started' | RunResult>) => {
      if (data !== 'started') return resolve(data);
      clearTimeout(timer);
      // Une seconde de plus : QuickJS s'arrête de lui-même, avec un message et ce qu'il a déjà affiché. SQLite ne sait pas le faire
      timer = setTimeout(() => stop(`Arrêté : le code tourne depuis plus de ${TIME_LIMIT_MS / 1000} secondes.`), TIME_LIMIT_MS + 1_000);
    });
    worker.postMessage({ language: sandboxLanguage(language), code, setup: setup ?? '' });
    void timer;
  }).finally(() => worker.terminate());
}
