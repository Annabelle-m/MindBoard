// Confirmation brève en haut à droite de l'écran : elle disparaît seule, ou avec sa croix.
import { el } from './dom';
import { icon } from './icons';

const DURATION_MS = 5000;

/** La fenêtre volante elle-même : une seule à la fois, avec sa croix, puis elle disparaît seule. */
function show(target: HTMLElement, content: Node, duration: number, warning = false): void {
  document.querySelector('.toast')?.remove();
  const close = el('button', 'toast-close', icon('close'));
  close.type = 'button';
  close.title = 'Fermer';
  close.setAttribute('aria-label', 'Fermer le message');
  const box = el('div', warning ? 'toast toast-warning' : 'toast', el('span', 'toast-icon', icon(warning ? 'alert' : 'check')), content, close);
  close.addEventListener('click', () => box.remove());
  box.style.setProperty('--toast-time', `${duration}ms`); // la barre de temps finit quand le message se ferme
  box.setAttribute('popover', 'manual'); // passe au-dessus d'une fenêtre ouverte
  target.append(box);
  box.showPopover?.();
  setTimeout(() => box.remove(), duration);
}

/** Message à deux lignes, annoncé par lui-même. */
export function toast(title: string, detail: string): void {
  show(document.body, el('div', 'toast-text', el('strong', '', title), el('p', '', detail)), DURATION_MS);
  document.querySelector('.toast')!.setAttribute('role', 'status');
}

/** Avertissement à deux lignes : il reste plus longtemps, le temps de lire ce qu'il faut faire. */
export function warn(title: string, detail: string): void {
  show(document.body, el('div', 'toast-text', el('strong', '', title), el('p', '', detail)), LINK_DURATION_MS, true);
  document.querySelector('.toast')!.setAttribute('role', 'alert');
}

/** Un lien à suivre (« Ouvrir ») laisse plus de temps. */
const LINK_DURATION_MS = 12_000;

/**
 * Message d'une page (interface CA-39) : un succès s'affiche en fenêtre volante en haut à droite, une erreur reste
 * dans la page. `target` est la zone annoncée aux lecteurs d'écran.
 */
export function report(target: HTMLElement, message = '', kind: 'ok' | 'error' | 'muted' = 'error', ...extra: Node[]): void {
  target.className = kind;
  if (kind !== 'ok' || !message) return target.replaceChildren(message, ...extra);
  target.replaceChildren();
  show(target, el('span', 'toast-text', message, ...extra), extra.length ? LINK_DURATION_MS : DURATION_MS);
}
