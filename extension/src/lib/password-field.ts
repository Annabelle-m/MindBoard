// Bouton « œil » des champs de mot de passe (spec docs/specs/interface.md, CA-20).
import { icon } from './icons';

const SHOW = 'Afficher le mot de passe';
const HIDE = 'Masquer le mot de passe';

/**
 * Ajoute un bouton œil à chaque champ de mot de passe de `root` qui n'en a pas encore.
 * Le champ reste le même élément (valeur, identifiant et écouteurs conservés) ; il est remasqué
 * à l'envoi et à la réinitialisation de son formulaire, pour qu'un mot de passe ne reste pas visible.
 */
export function mountPasswordToggles(root: ParentNode = document): void {
  for (const input of root.querySelectorAll<HTMLInputElement>('input[type="password"]')) {
    if (input.closest('.password-field')) continue;
    const form = input.form;
    const wrapper = document.createElement('div');
    wrapper.className = 'password-field';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'toggle-password';

    const show = (visible: boolean) => {
      input.type = visible ? 'text' : 'password';
      button.setAttribute('aria-label', visible ? HIDE : SHOW);
      button.setAttribute('aria-pressed', String(visible));
      button.replaceChildren(icon(visible ? 'eyeOff' : 'eye'));
    };
    button.addEventListener('click', () => show(input.type === 'password'));
    form?.addEventListener('submit', () => show(false));
    form?.addEventListener('reset', () => show(false));

    input.replaceWith(wrapper);
    wrapper.append(input, button);
    show(false);
  }
}
