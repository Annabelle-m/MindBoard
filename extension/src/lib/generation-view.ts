// Rendu d'un résumé ou d'un cours, commun à la page de lecture et à la playlist. Markdown assaini, le reste en texte.
import type { Generation } from './generations';
import { COURSE_SECTIONS } from './language';
import { renderMarkdown } from './markdown';

type Section = Generation['sections'][number];

export function sectionBlock(section: Section): HTMLElement {
  const block = document.createElement('section');
  block.className = 'generation-section';
  const h2 = document.createElement('h2');
  h2.textContent = section.title;
  const body = document.createElement('div');
  body.className = 'markdown';
  body.append(renderMarkdown(section.content));
  if (!COURSE_SECTIONS.answers.test(section.title)) {
    block.append(h2, body);
    return block;
  }
  // Corrigés repliés : on cherche d'abord (CA-31)
  const details = document.createElement('details');
  details.className = 'answers';
  const summary = document.createElement('summary');
  const hint = document.createElement('span');
  hint.textContent = 'Cherchez d\'abord, puis cliquez pour comparer.';
  summary.append(h2, hint);
  details.append(summary, body);
  block.append(details);
  return block;
}

/** Les trois temps d'un cours, avec un lien vers le début de chacun. Aucun pour un ancien cours. */
export function courseSteps(sections: Section[], blocks: ArrayLike<Element>): HTMLLIElement[] {
  const starts = [
    ['Comprendre', 'Explications', 0],
    ['Appliquer', 'Mise en situation', sections.findIndex((s) => COURSE_SECTIONS.scenario.test(s.title))],
    ['S\'exercer', 'Exercices corrigés', sections.findIndex((s) => COURSE_SECTIONS.exercises.test(s.title))],
  ] as const;
  if (starts.some(([, , index]) => index < 0)) return [];
  return starts.map(([name, detail, index]) => {
    const target = blocks[index]!;
    target.id = `etape-${index}`;
    const link = document.createElement('a');
    link.href = `#etape-${index}`;
    const strong = document.createElement('strong');
    strong.textContent = name;
    const span = document.createElement('span');
    span.textContent = detail;
    link.append(strong, span);
    const li = document.createElement('li');
    li.append(link);
    return li;
  });
}
