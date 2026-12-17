// Fenêtre « Renommer » d'un article (interface CA-37), commune à l'accueil, à la bibliothèque et au whiteboard.
import { boardErrorMessage, renameCard } from './board';
import { el } from './dom';
import { openModal } from './modal';

/** Renvoie le nouveau titre enregistré, ou null si la fenêtre est fermée sans rien changer. */
export function askNewTitle(card: { id: number; title: string }): Promise<string | null> {
  return new Promise((resolve) => {
    const input = el('input');
    input.value = card.title;
    input.required = true;
    input.maxLength = 300;
    input.autocomplete = 'off';
    input.setAttribute('aria-label', 'Titre');
    const save = el('button', 'primary', 'Enregistrer');
    save.type = 'submit';
    const cancel = el('button', '', 'Annuler');
    cancel.type = 'button';
    const error = el('p', 'error');
    error.setAttribute('role', 'alert');
    const form = el('form', 'stack', input, error, el('div', 'pair', save, cancel));
    let renamed: string | null = null;
    const dialog = openModal('Renommer', [form], { className: 'rename-dialog', closable: false, onClose: () => resolve(renamed) });
    cancel.addEventListener('click', () => dialog.close());
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const title = input.value.trim();
      if (!title) return void (error.textContent = 'Saisissez un titre.');
      if (save.disabled) return;
      save.disabled = true;
      try {
        renamed = (await renameCard(card.id, title)).title;
        dialog.close();
      } catch (e) {
        error.textContent = boardErrorMessage(e);
        save.disabled = false;
      }
    });
    input.select();
  });
}
