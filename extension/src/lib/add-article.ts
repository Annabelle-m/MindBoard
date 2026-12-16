// « Ajouter un article » (B-12, CA-12) : enregistre une page à partir de son adresse.
// La page est ouverte dans un onglet en arrière-plan, pour être lue exactement comme depuis le popup.
import { el, link, $ } from './dom';
import { extractTab, withTranscript } from './extract-tab';
import { checkSupportedUrl, UnsupportedPageError, type Kind } from './page-support';
import { cardLink, saveCard, saveErrorMessage, type SaveResult } from './save-card';
import { getApiUrl, originPattern } from './storage';

const LOAD_TIMEOUT_MS = 30_000;
const POLL_MS = 250;
/** Onglet chargé dont l'adresse reste cachée : la page a redirigé vers un site non autorisé. */
const HIDDEN_URL_MS = 3_000;

class InvalidUrlError extends Error {}
class AccessRefusedError extends Error {}

export function normalizeArticleUrl(input: string): string {
  const text = input.trim();
  const withScheme = /^[a-z][a-z\d+.-]*:/i.test(text) && !/^[^/]+:\d+(\/|$)/.test(text) ? text : `https://${text}`;
  if (!text || /\s/.test(text) || !URL.canParse(withScheme)) throw new InvalidUrlError();
  return checkSupportedUrl(withScheme).href;
}

/** Accès accordé à un site, à rendre après la lecture. */
export interface SiteAccess {
  url: string;
  release: () => Promise<void>;
}

/** À appeler directement depuis un clic : le navigateur n'accepte la demande d'accès que dans ce cas. */
export async function requestAccess(input: string): Promise<SiteAccess> {
  const url = normalizeArticleUrl(input);
  const origin = originPattern(url);
  if (!(await chrome.permissions.request({ origins: [origin] }))) throw new AccessRefusedError();
  return {
    url,
    release: async () => {
      // L'accès au site ne sert qu'à cette lecture. Celui de l'API, lui, reste nécessaire
      if (origin !== originPattern(await getApiUrl())) await chrome.permissions.remove({ origins: [origin] }).catch(() => {});
    },
  };
}

/** Lit la page dans un onglet en arrière-plan, l'enregistre, puis rend l'accès au site. `kind` : type déjà connu, sinon celui de la page. */
export async function readAndSave({ url, release }: SiteAccess, kind?: Kind, categoryId: number | null = null): Promise<SaveResult> {
  try {
    const { id } = await chrome.tabs.create({ url, active: false });
    try {
      const page = await withTranscript(id, await extractTab(await loadedTab(id!)));
      return await saveCard(page, { kind: kind ?? page.kind, categoryId });
    } finally {
      await chrome.tabs.remove(id!).catch(() => {}); // déjà fermé par l'utilisateur
    }
  } finally {
    await release();
  }
}

export const addFromUrl = async (input: string): Promise<SaveResult> => readAndSave(await requestAccess(input));

async function loadedTab(id: number): Promise<chrome.tabs.Tab> {
  const start = Date.now();
  let hiddenSince: number | null = null;
  while (Date.now() - start < LOAD_TIMEOUT_MS) {
    const tab = await chrome.tabs.get(id);
    if (tab.status === 'complete') {
      if (tab.url?.startsWith('http')) return tab;
      hiddenSince ??= Date.now();
      if (Date.now() - hiddenSince > HIDDEN_URL_MS) break;
    } else {
      hiddenSince = null;
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  throw new UnsupportedPageError();
}

export function addErrorMessage(error: unknown): string {
  if (error instanceof InvalidUrlError) return 'Adresse invalide. Exemple : https://exemple.fr/article';
  if (error instanceof AccessRefusedError) return "Accès au site refusé : l'article n'a pas pu être lu.";
  if (error instanceof UnsupportedPageError) return "Cette page n'a pas pu être lue d'ici. Ouvrez-la, puis cliquez sur l'icône MindBoard de la barre d'outils.";
  return saveErrorMessage(error);
}

/** Branche tous les boutons « Ajouter un article » de la page sur une même fenêtre. */
export function mountAddArticle(): void {
  const buttons = document.querySelectorAll('.add-article');
  if (buttons.length === 0) return;
  let added = false;

  const input = el('input');
  input.id = 'add-url';
  input.required = true;
  input.placeholder = 'https://exemple.fr/article';
  input.inputMode = 'url';
  const label = el('label', '', "Adresse de l'article");
  label.htmlFor = input.id;
  const status = el('p');
  status.id = 'add-status';
  status.setAttribute('role', 'status');
  const submit = el('button', 'primary', 'Ajouter');
  submit.type = 'submit';
  const close = el('button', '', 'Fermer');
  close.id = 'add-close';
  close.type = 'button';
  const form = el('form', 'stack', el('h2', '', 'Ajouter un article'), label, input,
    el('p', 'muted', "Votre navigateur peut demander l'accès à ce site, le temps de lire la page."),
    status, el('div', 'pair dialog-actions', submit, close));
  form.id = 'add-form';
  const dialog = el('dialog', '', form);
  dialog.setAttribute('aria-label', 'Ajouter un article');
  document.body.append(dialog);

  const show = (kind: string, ...content: (Node | string)[]) => {
    status.className = kind;
    status.replaceChildren(...content);
  };
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    show('', el('span', 'spinner'), ' Lecture de la page…');
    try {
      const result = await addFromUrl(input.value);
      const text = result.status === 'saved' ? 'Article enregistré. ' : 'Cet article est déjà enregistré. ';
      added ||= result.status === 'saved';
      input.value = '';
      show('ok', text, link(cardLink(result.cardId), '', 'Voir la carte'));
    } catch (e) {
      show('error', addErrorMessage(e));
    } finally {
      submit.disabled = false;
    }
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { if (added) location.reload(); }); // la page montre le nouvel article
  for (const button of buttons) {
    button.addEventListener('click', () => {
      show('');
      dialog.showModal();
      $('add-url').focus();
    });
  }
}
