// Avertissement « votre clé API n'a plus de crédits » (spec docs/specs/cle-api.md, CA-18).
// L'API le signale par l'en-tête X-LLM-Warning ; lib/api.ts le note dans le stockage. La page visible
// l'affiche alors, puis l'efface ; sans page visible (génération lancée depuis le popup), il attend la
// prochaine page ouverte, par exemple l'onglet du résumé.
import { USER_KEY_EXHAUSTED_KEY } from './storage';
import { warn } from './toast';

const TITLE = "Votre clé API n'a plus de crédits";
const DETAIL = "Le service gratuit a pris le relais. Rechargez votre clé chez son fournisseur, ou choisissez le service gratuit dans les Paramètres.";

async function showPending(): Promise<void> {
  if (document.visibilityState !== 'visible') return;
  if (!(USER_KEY_EXHAUSTED_KEY in await chrome.storage.local.get(USER_KEY_EXHAUSTED_KEY))) return;
  await chrome.storage.local.remove(USER_KEY_EXHAUSTED_KEY); // une seule page l'affiche
  warn(TITLE, DETAIL);
}

export function watchUserKeyWarning(): void {
  void showPending();
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[USER_KEY_EXHAUSTED_KEY]?.newValue !== undefined) void showPending();
  });
  document.addEventListener('visibilitychange', () => void showPending());
}
