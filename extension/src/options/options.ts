// Options : URL de l'API. Une URL autre que localhost demande l'autorisation d'accès à cet hôte
// (optional_host_permissions). La clé LLM viendra en B-11.
import { api, ApiError } from '../lib/api';
import { getApiUrl, normalizeApiUrl, originPattern, setApiUrl, InvalidApiUrlError } from '../lib/storage';

const form = document.getElementById('api-form') as HTMLFormElement;
const input = document.getElementById('api-url') as HTMLInputElement;
const status = document.getElementById('status')!;
const testButton = document.getElementById('test-api') as HTMLButtonElement;

function say(message: string, kind: 'ok' | 'error'): void {
  status.textContent = message;
  status.className = kind;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  let url: string;
  try {
    url = normalizeApiUrl(input.value);
  } catch (e) {
    say((e as InvalidApiUrlError).message, 'error');
    return;
  }
  // Firefox n'accepte permissions.request() que directement dans le geste de l'utilisateur : avant tout await.
  const granted = await chrome.permissions.request({ origins: [originPattern(url)] });
  if (!granted) {
    say("Accès refusé : l'extension ne pourra pas joindre cette API.", 'error');
    return;
  }
  input.value = await setApiUrl(url);
  say('URL enregistrée.', 'ok');
});

testButton.addEventListener('click', async () => {
  try {
    await api('/health', { auth: false });
    say('API joignable.', 'ok');
  } catch (e) {
    say(e instanceof ApiError ? `L'API répond, mais : ${e.message}` : (e as Error).message, 'error');
  }
});

input.value = await getApiUrl();
