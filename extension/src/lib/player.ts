// Lecteurs vidéo de la playlist (whiteboard, CA-16 et CA-18).
import { peertubeId } from './peertube';
import { youtubeThumbnail } from './card-images';

const YOUTUBE_HOST = 'www.youtube.com'; // pas « youtube-nocookie », que certains réseaux bloquent
export const YOUTUBE_ORIGIN = `https://${YOUTUBE_HOST}/*`;
/** Origine annoncée au lecteur YouTube, qui refuse une page d'extension sans origine (erreur 153). */
const REFERER = 'https://mindboard-api-a8lr.onrender.com/';
const RULE_ID = 1;
const FRAME_RULE_ID = 2;

export const isYoutube = (url: string): boolean => youtubeThumbnail(url) !== null;

/** Adresse du lecteur intégrable, ou null si la vidéo ne peut se lire que sur son site. */
export function embedUrl(url: string): string | null {
  const thumbnail = youtubeThumbnail(url);
  if (thumbnail) return `https://${YOUTUBE_HOST}/embed/${thumbnail.split('/')[4]}?autoplay=1&rel=0&enablejsapi=1`;
  const id = peertubeId(url);
  return id ? `${new URL(url).origin}/videos/embed/${id}?autoplay=1&api=1` : null;
}

/**
 * Appelle `ended` quand la vidéo de ce cadre se termine (CA-20). Les deux lecteurs le disent par message, une fois qu'on
 * s'est présenté : aucun code distant n'est chargé. Renvoie de quoi arrêter l'écoute.
 */
export function onVideoEnd(frame: HTMLIFrameElement, ended: () => void): () => void {
  const { origin } = new URL(frame.src);
  const youtube = origin === `https://${YOUTUBE_HOST}`;
  const send = (message: unknown) => frame.contentWindow?.postMessage(JSON.stringify(message), origin);
  const hello = () => send(youtube ? { event: 'listening', id: 1, channel: 'widget' } : { method: 'peertube::__ready', params: 'ping' });
  let timer: ReturnType<typeof setInterval> | undefined;
  const onLoad = () => {
    clearInterval(timer);
    hello();
    timer = setInterval(hello, 500); // le lecteur n'écoute pas encore quand sa page vient de se charger
  };
  const onMessage = (event: MessageEvent) => {
    if (event.source !== frame.contentWindow || event.origin !== origin || typeof event.data !== 'string') return;
    let message: { event?: string; info?: unknown; method?: string; params?: unknown } | null;
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }
    clearInterval(timer);
    const state = (value: unknown, key: string) => (value as Record<string, unknown> | null | undefined)?.[key];
    if (message?.method === 'peertube::__ready' && message.params === 'ping') send({ method: 'peertube::__ready', params: 'pong' });
    const over = youtube
      ? (message?.event === 'onStateChange' && message.info === 0) || (message?.event === 'infoDelivery' && state(message.info, 'playerState') === 0)
      : (message?.method === 'peertube::playbackStatusChange' && message.params === 'ended')
        || (message?.method === 'peertube::playbackStatusUpdate' && state(message.params, 'playbackState') === 'ended');
    if (over) ended();
  };
  const stop = () => {
    clearInterval(timer);
    frame.removeEventListener('load', onLoad);
    window.removeEventListener('message', onMessage);
  };
  frame.addEventListener('load', onLoad);
  window.addEventListener('message', onMessage);
  return stop;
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
