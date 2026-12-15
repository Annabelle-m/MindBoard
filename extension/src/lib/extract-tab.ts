// Extraction de la page d'un onglet, appelée par le popup (B-04) sur l'onglet actif.
// Rien n'est chargé en permanence : le script d'extraction est injecté seulement à ce moment-là.
import { checkSupportedUrl, UnsupportedPageError, type Extracted } from './page-support';

export type PageResult = { ok: true; page: Extracted } | { ok: false };

export async function extractTab(tab: { id?: number; url?: string }): Promise<Extracted> {
  // L'URL est vérifiée avant toute injection et tout appel à l'API (CA-7).
  if (tab.id === undefined || !tab.url) throw new UnsupportedPageError();
  checkSupportedUrl(tab.url);

  let result: PageResult | undefined;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['extract-page.js'] });
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => (globalThis as any).__mindboardExtract(),
    });
    result = injection?.result as PageResult | undefined;
  } catch {
    // Injection refusée par le navigateur (page protégée, onglet fermé…).
    throw new UnsupportedPageError();
  }
  if (!result?.ok) throw new UnsupportedPageError();
  return result.page;
}
