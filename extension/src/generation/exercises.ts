// « S'entraîner » sous un cours (A-13, spec docs/specs/cours.md, CA-15 à CA-18).
// Énoncés, choix et corrections viennent de l'IA : Markdown assaini, ou texte seul.
import { $, el } from '../lib/dom';
import { createExercises, listExercises, submitAnswer, VERDICTS, type Answer, type Attempt, type Exercise } from '../lib/exercises';
import { generateErrorMessage } from '../lib/generate';
import { highlight, tokenize } from '../lib/highlight';
import { icon } from '../lib/icons';
import { renderMarkdown } from '../lib/markdown';
import { isRunnable, runCode } from '../lib/sandbox';

const KINDS: Record<Exercise['kind'], string> = { choice: 'À choix', text: 'Réponse écrite', code: 'Code' };
const MAX_ANSWER = 10_000;

const markdown = (text: string, className = 'markdown') => {
  const box = el('div', className);
  box.append(renderMarkdown(text));
  return box;
};
const waiting = (text: string) => el('p', 'generating', el('span', 'spinner'), text);
function button(className: string, ...content: (Node | string)[]): HTMLButtonElement {
  const element = el('button', className, ...content);
  element.type = 'button';
  return element;
}

export async function mountExercises(generationId: number): Promise<void> {
  const list = $('exercise-list');
  const create = $<HTMLButtonElement>('exercises-create');
  const status = $('exercises-status');
  const show = (exercises: Exercise[]) => {
    $('exercises-intro').hidden = exercises.length > 0;
    list.replaceChildren(...exercises.map(card));
    score(exercises);
  };
  create.addEventListener('click', async () => {
    create.disabled = true; // un deuxième clic n'envoie rien (CA-16)
    status.replaceChildren(waiting('L\'IA prépare vos exercices… Cela peut prendre une minute.'));
    try {
      show(await createExercises(generationId));
      status.replaceChildren();
    } catch (e) {
      status.replaceChildren(el('p', 'error', generateErrorMessage(e)));
    } finally {
      create.disabled = false;
    }
  });
  show(await listExercises(generationId));
  $('exercises').hidden = false;
}

/** Recompté après chaque correction. */
let refreshScore = () => {};
function score(exercises: Exercise[]): void {
  refreshScore = () => {
    const done = exercises.filter(({ attempt }) => attempt?.verdict === 'correct').length;
    $('exercises-score').textContent = exercises.length ? `${done} / ${exercises.length} réussis` : '';
  };
  refreshScore();
}

function card(exercise: Exercise): HTMLElement {
  const correction = el('div', 'correction');
  correction.setAttribute('role', 'status');
  const badge = el('span', 'verdict');
  const { field, read, mark } = FIELDS[exercise.kind](exercise);
  const submit = button('primary', 'Corriger');
  const message = el('p', 'error');
  message.setAttribute('role', 'alert');

  const showAttempt = (attempt: Attempt) => {
    exercise.attempt = attempt;
    badge.className = `verdict ${attempt.verdict}`;
    badge.textContent = VERDICTS[attempt.verdict];
    const solution = el('details', 'solution', el('summary', '', 'Voir la solution'), markdown(attempt.solution));
    correction.className = `correction ${attempt.verdict}`;
    correction.replaceChildren(markdown(attempt.feedback), solution);
    mark?.(attempt);
    submit.textContent = 'Corriger à nouveau';
    refreshScore();
  };

  submit.addEventListener('click', async () => {
    const answer = read();
    message.textContent = answer ? '' : exercise.kind === 'choice' ? 'Cochez au moins un choix.' : 'Écrivez d\'abord votre réponse.';
    if (!answer || submit.disabled) return;
    submit.disabled = true;
    correction.className = 'correction';
    correction.replaceChildren(waiting(exercise.kind === 'choice' ? 'Correction…' : 'L\'IA corrige votre réponse…'));
    try {
      showAttempt(await submitAnswer(exercise.id, answer));
    } catch (e) {
      correction.replaceChildren();
      message.textContent = generateErrorMessage(e); // la réponse reste à l'écran (CA-13)
    } finally {
      submit.disabled = false;
    }
  });

  const box = el('li', 'exercise',
    el('header', '', el('h3', '', `Exercice ${exercise.position + 1}`), el('span', 'tag kind', KINDS[exercise.kind]), badge),
    markdown(exercise.question), field, el('div', 'exercise-actions', submit), message, correction);
  box.dataset.id = String(exercise.id);
  box.dataset.kind = exercise.kind;
  if (exercise.attempt) showAttempt(exercise.attempt);
  return box;
}

interface Field {
  field: HTMLElement;
  /** Réponse saisie, ou null si elle est vide. */
  read: () => Answer | null;
  /** Montre la correction sur les choix. */
  mark?: (attempt: Attempt) => void;
}

const FIELDS: Record<Exercise['kind'], (exercise: Exercise) => Field> = { choice: choiceField, text: textField, code: codeField };

function choiceField({ id, options, multiple, attempt }: Exercise): Field {
  const inputs = options.map((_, position) => {
    const input = el('input');
    input.type = multiple ? 'checkbox' : 'radio';
    input.name = `exercice-${id}`;
    input.value = String(position);
    input.checked = attempt?.selected.includes(position) ?? false;
    return input;
  });
  const labels = options.map((content, position) => el('label', 'option', inputs[position]!, markdown(content, 'option-text')));
  const field = el('fieldset', 'options', el('legend', 'muted', multiple ? 'Plusieurs réponses possibles' : 'Une seule réponse'), ...labels);
  // Nouvel essai : l'ancienne correction ne doit pas donner la réponse
  field.addEventListener('change', () => { for (const label of labels) label.classList.remove('good', 'bad'); });
  return {
    field,
    read: () => {
      const selected = inputs.filter(({ checked }) => checked).map(({ value }) => Number(value));
      return selected.length ? { selected } : null;
    },
    mark: ({ selected, correct_options: good }) => labels.forEach((label, position) => {
      label.classList.toggle('good', good.includes(position));
      label.classList.toggle('bad', selected.includes(position) && !good.includes(position));
    }),
  };
}

function textField({ position, attempt }: Exercise): Field {
  const area = el('textarea', 'answer');
  area.rows = 5;
  area.maxLength = MAX_ANSWER;
  area.value = attempt?.answer ?? '';
  area.placeholder = 'Votre réponse, avec vos mots…';
  area.setAttribute('aria-label', `Votre réponse à l'exercice ${position + 1}`);
  return { field: area, read: () => (area.value.trim() ? { answer: area.value } : null) };
}

function codeField({ position, language, starter, setup, attempt }: Exercise): Field {
  const area = el('textarea', 'answer code');
  area.maxLength = MAX_ANSWER;
  area.value = attempt?.answer ?? starter ?? '';
  area.rows = Math.min(18, Math.max(7, area.value.split('\n').length + 2));
  area.spellcheck = false;
  area.setAttribute('autocapitalize', 'off');
  area.setAttribute('aria-label', `Votre code pour l'exercice ${position + 1}. Maj + Tab pour sortir de l'éditeur.`);
  area.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab' || event.shiftKey) return; // Maj + Tab sort de l'éditeur
    event.preventDefault();
    area.setRangeText('  ', area.selectionStart, area.selectionEnd, 'end');
    paint();
  });

  // Coloration (CA-21) : le texte coloré est dessiné sous la zone de saisie, dont le texte devient transparent.
  // Le curseur, la sélection, le correcteur et l'accessibilité restent ceux de la vraie zone de saisie.
  const colors = el('code', '');
  const backdrop = el('pre', 'code-highlight', colors);
  backdrop.setAttribute('aria-hidden', 'true');
  const colored = tokenize(language, '') !== null;
  const paint = () => {
    if (!colored) return;
    colors.replaceChildren(...highlight(language, area.value), '\n'); // la dernière ligne vide garde sa hauteur
    backdrop.scrollTop = area.scrollTop;
    backdrop.scrollLeft = area.scrollLeft;
  };
  area.addEventListener('input', paint);
  area.addEventListener('scroll', () => { backdrop.scrollTop = area.scrollTop; backdrop.scrollLeft = area.scrollLeft; });
  paint();
  const input = colored ? el('div', 'code-input', backdrop, area) : area;
  if (colored) area.classList.add('highlighted');

  const output = el('pre', 'run-output');
  output.hidden = true;
  output.setAttribute('role', 'status');
  /** Dernier résultat, et le code qui l'a produit : un résultat périmé n'est pas envoyé à la correction. */
  let last: { code: string; output: string } | null = null;
  const bar = el('div', 'code-bar', el('span', 'code-language', language ?? ''));
  if (isRunnable(language)) {
    const run = button('run', icon('play'), 'Exécuter');
    run.addEventListener('click', async () => {
      run.disabled = true;
      output.hidden = false;
      output.className = 'run-output';
      output.textContent = 'Exécution…';
      const code = area.value;
      const result = await runCode(language!, code, setup);
      last = { code, output: result.output };
      output.className = `run-output ${result.ok ? '' : 'failed'}`;
      output.textContent = result.output || '(aucun affichage : utilisez console.log)';
      run.disabled = false;
    });
    bar.append(run);
  } else {
    bar.append(el('span', 'muted', 'L\'IA corrige ce langage à la lecture'));
  }
  const field = el('div', 'editor', bar, input, output);
  if (setup) field.prepend(el('details', 'setup', el('summary', '', 'Tables déjà créées'), el('pre', '', el('code', '', ...highlight(language, setup)))));
  return {
    field,
    read: () => {
      if (!area.value.trim()) return null;
      return { answer: area.value, ...(last?.code === area.value && last.output && { output: last.output }) };
    },
  };
}
