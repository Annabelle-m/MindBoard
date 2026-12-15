// Confirmation brève en haut à droite de l'écran : elle disparaît seule, ou avec sa croix.
import { el } from './dom';
import { icon } from './icons';

const DURATION_MS = 5000;

export function toast(title: string, detail: string): void {
  document.querySelector('.toast')?.remove(); // une seule à la fois
  const close = el('button', 'toast-close', icon('close'));
  close.type = 'button';
  close.title = 'Fermer';
  close.setAttribute('aria-label', 'Fermer le message');
  const box = el('div', 'toast', el('span', 'toast-icon', icon('check')), el('div', '', el('strong', '', title), el('p', '', detail)), close);
  close.addEventListener('click', () => box.remove());
  box.setAttribute('role', 'status');
  document.body.append(box);
  setTimeout(() => box.remove(), DURATION_MS);
}
