// Affichage d'un code de récupération (mot de passe oublié, spec docs/specs/auth.md CA-33 et CA-34).
// Le code n'est montré qu'une fois : l'API n'en garde que le hash.
import { el } from './dom';

/**
 * Remplit `panel` avec le code, un bouton pour le copier et un bouton pour continuer.
 * `onContinue` est appelé une fois, quand l'utilisateur confirme avoir noté le code.
 */
export function showRecoveryCode(
  panel: HTMLElement, code: string, intro: string, onContinue: () => void | Promise<void>,
  continueLabel = "J'ai noté mon code, continuer",
): void {
  const copy = el('button', '', 'Copier le code');
  copy.type = 'button';
  copy.addEventListener('click', () => {
    navigator.clipboard.writeText(code).then(
      () => { copy.textContent = 'Code copié'; },
      () => { copy.textContent = 'Copie impossible : recopiez le code'; },
    );
  });
  const next = el('button', 'primary', continueLabel);
  next.type = 'button';
  next.addEventListener('click', async () => {
    next.disabled = true;
    try {
      await onContinue();
    } finally {
      next.disabled = false;
    }
  }, { once: true });

  const value = el('p', 'recovery-code', code); // texte, jamais du HTML
  value.setAttribute('aria-label', `Code de récupération : ${code.split('').join(' ')}`);
  panel.replaceChildren(
    el('h2', '', 'Code de récupération'),
    el('p', 'muted', intro),
    value,
    el('div', 'pair', copy, next),
  );
  next.focus();
}
