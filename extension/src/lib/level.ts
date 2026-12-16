// Choix avant de générer : niveau, et longueur pour un résumé (spec docs/specs/generation.md, CA-30 et CA-39). Le dernier choix est gardé par le navigateur.
import { el } from './dom';
import type { GenerationKind } from './generate';

export type Level = 'beginner' | 'experienced' | 'expert';
export type Length = 'short' | 'detailed';
/** Ce que l'utilisateur choisit avant une génération. `length` : pour un résumé seulement. */
export interface TextOptions {
  level: Level;
  length?: Length;
}

const INTRO: Record<GenerationKind, string> = {
  course: 'Le cours comprend des explications, une mise en situation et des exercices corrigés.',
  summary: 'Le résumé adapte son vocabulaire et ses détails à ce que vous savez déjà.',
};
const LEVELS: [Level, string, string][] = [
  ['beginner', 'Débutant', 'Je découvre le sujet : tout est défini, simplement.'],
  ['experienced', 'Expérimenté', 'Je connais les bases : bonnes pratiques et cas réels.'],
  ['expert', 'Expert', 'Je maîtrise : mécanismes internes, limites et compromis.'],
];
export const LENGTHS: [Length, string, string][] = [['short', 'Concis', 'Le principal'], ['detailed', 'Détaillé', 'Toutes les idées']];
const KEY = 'course-level';
const LENGTH_KEY = 'summary-length';

export const lastLength = (): Length => (localStorage.getItem(LENGTH_KEY) === 'detailed' ? 'detailed' : 'short');

/** Niveau rappelé par l'API à la fin du titre (CA-29), ou null pour un texte sans niveau. */
export function levelOf(title: string): Level | null {
  const name = /\((?:[^(),]+, )?niveau ([^()]+)\)$/.exec(title)?.[1];
  return LEVELS.find(([, label]) => label.toLowerCase() === name)?.[0] ?? null;
}

/** Longueur rappelée par l'API à la fin du titre (CA-38), ou null. */
export function lengthOf(title: string): Length | null {
  const name = /\(([^(),]+)(?:, niveau [^()]+)?\)$/.exec(title)?.[1];
  return LENGTHS.find(([, label]) => label.toLowerCase() === name)?.[0] ?? null;
}

/** Deux choix côte à côte, comme dans la bibliothèque. */
function lengthField(): HTMLElement {
  const choices = LENGTHS.map(([length, name, detail]) => {
    const radio = el('input');
    radio.type = 'radio';
    radio.name = 'summary-length';
    radio.value = length;
    radio.checked = length === lastLength();
    radio.addEventListener('change', () => localStorage.setItem(LENGTH_KEY, length));
    return el('label', '', radio, el('span', '', el('strong', '', name), detail));
  });
  const field = el('div', 'length-choices', ...choices);
  field.setAttribute('role', 'radiogroup');
  field.setAttribute('aria-label', 'Longueur du résumé');
  return field;
}

/** Demande le niveau, et la longueur d'un résumé. Renvoie null si la fenêtre est fermée sans choisir : rien ne doit alors être envoyé. */
export function askOptions(kind: GenerationKind): Promise<TextOptions | null> {
  return new Promise((resolve) => {
    const last = localStorage.getItem(KEY) ?? 'beginner';
    const dialog = el('dialog', 'level-dialog', ...(kind === 'summary'
      ? [el('h2', '', 'Quel résumé ?'), lengthField(), el('h3', '', 'Votre niveau')]
      : [el('h2', '', 'Quel est votre niveau ?')]), el('p', 'muted', INTRO[kind]));
    for (const [level, name, detail] of LEVELS) {
      const choice = el('button', 'level-choice', el('strong', '', name), el('span', '', detail));
      choice.type = 'button';
      choice.value = level;
      choice.autofocus = level === last;
      choice.addEventListener('click', () => {
        localStorage.setItem(KEY, level);
        resolve(kind === 'summary' ? { level, length: lastLength() } : { level }); // tout de suite : « close » arrive plus tard et laisserait passer un double clic
        dialog.close();
      });
      dialog.append(choice);
    }
    const cancel = el('button', 'level-cancel', 'Annuler');
    cancel.type = 'button';
    cancel.addEventListener('click', () => dialog.close());
    dialog.append(cancel);
    dialog.setAttribute('aria-label', kind === 'course' ? 'Choisir le niveau du cours' : 'Choisir la longueur et le niveau du résumé');
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(null); // sans effet si un niveau a été choisi
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}
