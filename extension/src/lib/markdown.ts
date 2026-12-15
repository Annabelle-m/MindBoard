// Markdown des sections (B-09, CA-16) : converti par marked, puis assaini par DOMPurify avant tout affichage.
// La réponse du LLM n'est pas fiable : elle peut reprendre du HTML ou des liens piégés venus d'une page enregistrée.
import createDOMPurify, { type DOMPurify } from 'dompurify';
import { marked } from 'marked';

/** Balises que produit le Markdown courant. Pas d'image : elle chargerait une adresse choisie par le LLM. */
const ALLOWED_TAGS = [
  'p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'em', 'del', 'code', 'pre', 'blockquote',
  'ul', 'ol', 'li', 'a', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
];
const ALLOWED_ATTR = ['href', 'title', 'start', 'align'];
/** Liens acceptés : http, https et mailto. Tout autre schéma (javascript:, data:, chrome-extension:…) est retiré. */
const SAFE_LINK = /^(?:https?:|mailto:)/i;

const instances = new WeakMap<object, DOMPurify>();

function purifier(win: Window): DOMPurify {
  let purify = instances.get(win);
  if (!purify) {
    purify = createDOMPurify(win as unknown as Parameters<typeof createDOMPurify>[0]);
    purify.addHook('afterSanitizeAttributes', (node) => {
      if (node.nodeName !== 'A') return;
      const href = node.getAttribute('href');
      if (href !== null && !SAFE_LINK.test(href.trim())) node.removeAttribute('href');
      // Les liens s'ouvrent dans un nouvel onglet, sans donner accès à la page de l'extension.
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    });
    instances.set(win, purify);
  }
  return purify;
}

/** Markdown → fragment DOM assaini, à insérer avec append() (jamais innerHTML). */
export function renderMarkdown(markdown: string, win: Window = window): DocumentFragment {
  const html = marked.parse(markdown, { async: false, gfm: true });
  return purifier(win).sanitize(html, { ALLOWED_TAGS, ALLOWED_ATTR, RETURN_DOM_FRAGMENT: true }) ?? win.document.createDocumentFragment();
}
