// Lecteurs vidéo de la playlist (whiteboard, CA-16 et CA-18).
import { peertubeId } from './peertube';
import { youtubeThumbnail } from './card-images';

const YOUTUBE_HOST = 'www.youtube-nocookie.com';
export const YOUTUBE_ORIGIN = `https://${YOUTUBE_HOST}/*`;
/** Origine annoncée au lecteur YouTube, qui refuse une page d'extension sans origine (erreur 153). */
const REFERER = 'https://mindboard-api-a8lr.onrender.com/';
const RULE_ID = 1;
const FRAME_RULE_ID = 2;

export const isYoutube = (url: string): boolean => youtubeThumbnail(url) !== null;

/** Adresse du lecteur intégrable, ou null si la vidéo ne peut se lire que sur son site. */
export function embedUrl(url: string): string | null {
  const thumbnail = youtubeThumbnail(url);
  if (thumbnail) return `https://${YOUTUBE_HOST}/embed/${thumbnail.split('/')[4]}?autoplay=1&rel=0`;
  const id = peertubeId(url);
  return id ? `${new URL(url).origin}/videos/embed/${id}` : null;
}

/** Joint l'origine aux requêtes du lecteur YouTube, pour cet onglet seulement. */
export async function allowYoutubePlayer(): Promise<void> {
  const tab = await chrome.tabs.getCurrent();
  if (tab?.id === undefined) return;
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [RULE_ID],
    addRules: [{
      id: RULE_ID,
      action: { type: 'modifyHeaders', requestHeaders: [{ header: 'referer', operation: 'set', value: REFERER }] },
      condition: { requestDomains: [YOUTUBE_HOST], resourceTypes: ['sub_frame'], tabIds: [tab.id] },
    }] as chrome.declarativeNetRequest.Rule[],
  });
}

/**
 * Autorise l'affichage de ces sites dans un cadre, pour cet onglet seulement : leurs en-têtes qui l'interdisent sont
 * retirés. Le cadre est isolé (`sandbox`) : le site ne peut pas emmener la page MindBoard ailleurs (CA-18).
 */
export async function allowFraming(hosts: string[]): Promise<void> {
  const tab = await chrome.tabs.getCurrent();
  if (tab?.id === undefined || !hosts.length) return;
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [FRAME_RULE_ID],
    addRules: [{
      id: FRAME_RULE_ID,
      action: { type: 'modifyHeaders', responseHeaders: ['x-frame-options', 'content-security-policy'].map((header) => ({ header, operation: 'remove' })) },
      condition: { requestDomains: hosts, resourceTypes: ['sub_frame'], tabIds: [tab.id] },
    }] as chrome.declarativeNetRequest.Rule[],
  });
}

export async function removePlayerRules(): Promise<void> {
  await chrome.declarativeNetRequest?.updateSessionRules({ removeRuleIds: [RULE_ID, FRAME_RULE_ID] });
}
