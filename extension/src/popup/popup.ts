// Popup : choisit l'écran selon la présence du jeton. Les formulaires de connexion arrivent en B-02,
// l'enregistrement de la page en B-04.
import { getToken, onTokenChange } from '../lib/storage';

const loginView = document.getElementById('login-view')!;
const mainView = document.getElementById('main-view')!;

function render(token: string | null): void {
  loginView.hidden = token !== null;
  mainView.hidden = token === null;
}

document.getElementById('open-whiteboard')!.addEventListener('click', async () => {
  await chrome.tabs.create({ url: chrome.runtime.getURL('whiteboard.html') });
  window.close();
});
for (const link of document.querySelectorAll('.open-options')) {
  link.addEventListener('click', () => chrome.runtime.openOptionsPage());
}

onTokenChange(render);
render(await getToken());
