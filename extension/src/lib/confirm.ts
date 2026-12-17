// Fenêtre de confirmation d'une suppression (interface CA-38), à la place de celle du navigateur.
import { el } from './dom';
import { openModal } from './modal';

/** Vrai si la personne clique sur « Supprimer » (ou `action`). « Annuler » et Échap ne suppriment rien. */
export function askDelete(title: string, message = '', action = 'Supprimer'): Promise<boolean> {
  return new Promise((resolve) => {
    const cancel = el('button', 'confirm-cancel', 'Annuler');
    const confirm = el('button', 'danger-confirm', action);
    cancel.type = confirm.type = 'button';
    let answer = false;
    const content = [...(message ? [el('p', 'muted', message)] : []), el('div', 'pair', cancel, confirm)];
    const dialog = openModal(title, content, { className: 'confirm-dialog', closable: false, onClose: () => resolve(answer) });
    cancel.addEventListener('click', () => dialog.close());
    confirm.addEventListener('click', () => {
      answer = true;
      dialog.close();
    });
    cancel.focus(); // Entrée par réflexe ne supprime rien
  });
}
