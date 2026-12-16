// Choix du niveau avant de générer un cours ou un résumé (spec docs/specs/generation.md, CA-30). Le dernier choix est gardé par le navigateur.
import { el } from './dom';
import type { GenerationKind } from './generate';

export type Level = 'beginner' | 'experienced' | 'expert';

const INTRO: Record<GenerationKind, string> = {
  course: 'Le cours comprend des explications, une mise en situation et des exercices corrigés.',
  summary: 'Le résumé adapte son vocabulaire et ses détails à ce que vous savez déjà.',
};
const LEVELS: [Level, string, string][] = [
  ['beginner', 'Débutant', 'Je découvre le sujet : tout est défini, simplement.'],
  ['experienced', 'Expérimenté', 'Je connais les bases : bonnes pratiques et cas réels.'],
  ['expert', 'Expert', 'Je maîtrise : mécanismes internes, limites et compromis.'],
];
const KEY = 'course-level';

/** Niveau rappelé par l'API à la fin du titre (CA-29), ou null pour un texte sans niveau. */
export function levelOf(title: string): Level | null {
  const name = /\(niveau ([^()]+)\)$/.exec(title)?.[1];
  return LEVELS.find(([, label]) => label.toLowerCase() === name)?.[0] ?? null;
}

/** Demande le niveau. Renvoie null si la fenêtre est fermée sans choisir : rien ne doit alors être envoyé. */
export function askLevel(kind: GenerationKind): Promise<Level | null> {
  return new Promise((resolve) => {
    const last = localStorage.getItem(KEY) ?? 'beginner';
    const dialog = el('dialog', 'level-dialog', el('h2', '', 'Quel est votre niveau ?'),
      el('p', 'muted', INTRO[kind]));
    for (const [level, name, detail] of LEVELS) {
      const choice = el('button', 'level-choice', el('strong', '', name), el('span', '', detail));
      choice.type = 'button';
      choice.value = level;
      choice.autofocus = level === last;
      choice.addEventListener('click', () => {
        localStorage.setItem(KEY, level);
        resolve(level); // tout de suite : « close » arrive plus tard et laisserait passer un double clic
        dialog.close();
      });
      dialog.append(choice);
    }
    const cancel = el('button', 'level-cancel', 'Annuler');
    cancel.type = 'button';
    cancel.addEventListener('click', () => dialog.close());
    dialog.append(cancel);
    dialog.setAttribute('aria-label', `Choisir le niveau du ${kind === 'course' ? 'cours' : 'résumé'}`);
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(null); // sans effet si un niveau a été choisi
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}
