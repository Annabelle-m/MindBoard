// Script injecté à la demande dans l'onglet (scripting.executeScript, permission activeTab).
// Il n'agit pas tout seul : il expose une fonction que extract-tab.ts appelle juste après l'injection.
import { extract, UnsupportedPageError } from '../lib/extract';
import { readTranscript } from '../lib/transcript';
import type { PageResult } from '../lib/extract-tab';

(globalThis as any).__mindboardExtract = (): PageResult => {
  try {
    return { ok: true, page: extract(document, location.href) };
  } catch (e) {
    if (e instanceof UnsupportedPageError) return { ok: false };
    throw e;
  }
};

/** Appelée seulement à l'enregistrement ou à la génération : elle ouvre un panneau de YouTube (extraction CA-8). */
(globalThis as any).__mindboardTranscript = () => readTranscript(document);
