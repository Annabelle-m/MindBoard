// Extraction de la page d'un onglet, appelée par le popup (B-04) sur l'onglet actif.
// Rien n'est chargé en permanence : le script d'extraction est injecté seulement à ce moment-là.
import { youtubeThumbnail } from './card-images';
import { peertubeId, type PeertubeVideo } from './peertube';
import { checkSupportedUrl, truncate, UnsupportedPageError, type Extracted } from './page-support';

/** Limite de l'API (docs/api.md). */
const MAX_CONTENT = 100_000;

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
  return peertubeId(result.page.url) ? withPeertube(tab.id, result.page) : result.page;
}

/** Vidéo PeerTube : description et sous-titres à la place du texte de la page, presque vide (CA-11). */
async function withPeertube(tabId: number, page: Extracted): Promise<Extracted> {
  try {
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => (globalThis as any).__mindboardPeertube() as Promise<PeertubeVideo | null>,
    });
    const video = injection?.result;
    if (!video) return page;
    const { title, content, transcript, image } = video;
    return { ...page, kind: 'video', title: truncate(title, 300), content: truncate(content, MAX_CONTENT), ...(transcript && { transcript }), ...(image && { image }) };
  } catch {
    return page;
  }
}

/**
 * Ajoute la transcription au contenu d'une vidéo. Sans transcription, ou si l'onglet a changé, la page est rendue telle quelle :
 * le titre et la description suffisent pour l'enregistrer (CA-9).
 */
export async function withTranscript(tabId: number | undefined, page: Extracted): Promise<Extracted> {
  if (tabId === undefined || page.transcript || !youtubeThumbnail(page.url)) return page;
  try {
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => (globalThis as any).__mindboardTranscript() as Promise<string | null>,
    });
    const text = injection?.result;
    if (!text) return page;
    const content = truncate(`${page.content}\n\nTranscription de la vidéo :\n${text}`, MAX_CONTENT);
    return { ...page, content, transcript: true };
  } catch {
    return page;
  }
}
