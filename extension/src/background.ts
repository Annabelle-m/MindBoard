// Arrière-plan : service worker sous Chrome, script d'arrière-plan sous Firefox (même fichier).
// B-08 : les résumés et cours sont générés ici, pour continuer même si l'utilisateur ferme le popup.
import { createRunner, generateFromPage, withKeepAlive, type GenerateRequest } from './lib/generate';

const runner = createRunner({
  generate: (request) => withKeepAlive(generateFromPage(request.page, request)),
  openTab: (path) => chrome.tabs.create({ url: chrome.runtime.getURL(path) }),
});

type Message = { type: 'generate'; request: GenerateRequest } | { type: 'generation-status'; url: string };

/** Seules les pages de l'extension elle-même peuvent lancer une génération. */
const fromOwnPage = (sender: chrome.runtime.MessageSender) =>
  sender.id === chrome.runtime.id && (sender.url ?? '').startsWith(chrome.runtime.getURL(''));

chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
  if (!fromOwnPage(sender)) return false;

  if (message.type === 'generation-status') {
    sendResponse({ busy: runner.busy(message.url) });
    return false;
  }

  if (message.type === 'generate') {
    void chrome.action.setBadgeText({ text: '…' });
    void runner.start(message.request).then(async (response) => {
      if (response.status === 'error') {
        // Si le popup a été fermé, l'erreur s'affichera à sa prochaine ouverture.
        await chrome.storage.local.set({ generationError: response.message });
        await chrome.action.setBadgeText({ text: '!' });
      } else if (response.status === 'done') {
        await chrome.action.setBadgeText({ text: '' });
      }
      sendResponse(response);
    });
    return true; // réponse asynchrone
  }
  return false;
});
