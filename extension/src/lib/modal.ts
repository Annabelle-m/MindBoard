// Fenêtre de l'application (docs/design/components.md) : titre, contenu, fermeture. Toutes les fenêtres passent par elle.
import { el } from './dom';
import { icon } from './icons';

interface ModalOptions {
  className?: string;
  /** Vrai par défaut : bouton « Fermer » et clic à côté. Faux quand la fenêtre attend une réponse (Échap reste possible). */
  closable?: boolean;
  /** Faux : un clic à côté ne ferme pas (la playlist, qu'on quitte et retrouve sans cesse). */
  closeOutside?: boolean;
  onClose?: () => void;
}

/** Ouvre la fenêtre ; elle quitte la page à sa fermeture (`close()`, Échap, bouton ou clic à côté). */
export function openModal(title: string, content: Node[], { className = '', closable = true, closeOutside = closable, onClose }: ModalOptions = {}): HTMLDialogElement {
  const header = el('header', 'modal-header', el('h2', '', title));
  const dialog = el('dialog', `modal ${className}`.trim(), header, ...content);
  if (closable) {
    const close = el('button', 'icon-button modal-close', icon('close'));
    close.type = 'button';
    close.setAttribute('aria-label', 'Fermer');
    close.addEventListener('click', () => dialog.close());
    header.append(close);
  }
  if (closeOutside) {
    // Le clic sur le voile arrive sur la fenêtre elle-même, sans marge intérieure qui le confondrait.
    dialog.addEventListener('click', (event) => {
      const box = dialog.getBoundingClientRect();
      if (event.target === dialog && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)) dialog.close();
    });
  }
  dialog.addEventListener('close', () => {
    dialog.remove();
    onClose?.();
  });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
