// Vue d'une génération (B-09, spec docs/specs/generation.md, CA-16) : generation.html?id=42.
// Titre, sources cliquables dans l'ordre, fournisseur et modèle, sections dans l'ordre.
// Le Markdown des sections est assaini par DOMPurify (lib/markdown.ts) ; tout le reste passe par textContent.
import { ApiError } from '../lib/api';
import { boardErrorMessage, safeHref } from '../lib/board';
import { generationLink, type GenerationKind } from '../lib/generate';
import { changeGeneration, formatDate, generationKindLabel, generationsErrorMessage, getGeneration, type Generation } from '../lib/generations';
import { levelOf, type Level } from '../lib/level';
import { renderMarkdown } from '../lib/markdown';
import { isLeaving, mountShell } from '../lib/shell';
import { onTokenChange } from '../lib/storage';

const $ = (id: string) => document.getElementById(id)!;

function sourceItem(source: Generation['sources'][number]): HTMLLIElement {
  const li = document.createElement('li');
  const href = safeHref(source.url);
  const title = document.createElement(href ? 'a' : 'span');
  title.textContent = source.title;
  if (href && title instanceof HTMLAnchorElement) {
    title.href = href;
    title.target = '_blank';
    title.rel = 'noopener noreferrer';
  }
  const domain = document.createElement('span');
  domain.className = 'muted';
  domain.textContent = href ? ` · ${new URL(href).hostname} · ` : ' · ';
  const card = document.createElement('a');
  card.href = `whiteboard.html?card=${source.card_id}`;
  card.textContent = 'voir la carte';
  li.append(title, domain, card);
  return li;
}

function sectionBlock(section: Generation['sections'][number]): HTMLElement {
  const block = document.createElement('section');
  block.className = 'generation-section';
  const h2 = document.createElement('h2');
  h2.textContent = section.title;
  const body = document.createElement('div');
  body.className = 'markdown';
  body.append(renderMarkdown(section.content));
  if (!/^corrigés?\b/i.test(section.title)) {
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

/** Les trois temps d'un cours, avec un lien vers le début de chacun. Absents d'un ancien cours : rien ne s'affiche. */
function renderSteps(sections: Generation['sections']): void {
  const starts = [
    ['Comprendre', 'Explications', 0],
    ['Appliquer', 'Mise en situation', sections.findIndex((s) => /mise en situation/i.test(s.title))],
    ['S\'exercer', 'Exercices corrigés', sections.findIndex((s) => /^exercices?\b/i.test(s.title))],
  ] as const;
  if (starts.some(([, , index]) => index < 0)) return;
  $('course-steps').replaceChildren(...starts.map(([name, detail, index]) => {
    const target = $('sections').children[index]!;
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
  }));
  $('course-steps').hidden = false;
}

/** Même texte, autre type ou autre niveau (CA-32). Sans carte source, il n'y a plus rien à relire : rien n'est proposé. */
function mountChange(generation: Generation): void {
  if (generation.sources.length === 0) return;
  const form = $('change') as HTMLFormElement;
  const submit = $('change-submit') as HTMLButtonElement;
  const status = $('change-status');
  const radios = [...form.querySelectorAll('input')];
  const level = levelOf(generation.title);
  const chosen = () => {
    const data = new FormData(form);
    return { kind: data.get('kind') as GenerationKind, level: data.get('level') as Level | null };
  };
  const refresh = () => {
    const choice = chosen();
    submit.disabled = !choice.level || (choice.kind === generation.kind && choice.level === level);
  };
  form.addEventListener('change', refresh);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const choice = chosen();
    if (submit.disabled || !choice.level) return;
    for (const control of [submit, ...radios]) control.disabled = true; // un deuxième clic n'envoie rien
    status.className = 'generating';
    const spinner = document.createElement('span');
    spinner.className = 'spinner';
    spinner.setAttribute('aria-hidden', 'true');
    status.replaceChildren(spinner, `${choice.kind === 'course' ? 'Cours' : 'Résumé'} en préparation… Cela peut prendre une minute. Le texte actuel est conservé.`);
    try {
      location.assign(generationLink(await changeGeneration(generation, choice.kind, choice.level)));
    } catch (e) {
      for (const radio of radios) radio.disabled = false;
      refresh();
      status.className = 'error';
      status.textContent = e instanceof ApiError && e.status === 404 ? "Une des cartes n'existe plus. Rechargez la page." : generationsErrorMessage(e);
    }
  });
  // Retour en arrière : la page gardée en mémoire montrerait encore l'attente
  addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });
  for (const radio of radios) radio.checked = radio.value === generation.kind || radio.value === level;
  form.hidden = false;
}

void mountShell();
// Connexion, déconnexion ou autre compte : le contenu affiché n'est plus forcément le sien
onTokenChange(() => { if (!isLeaving()) location.reload(); });

const id = Number(new URLSearchParams(location.search).get('id'));
try {
  const generation = await getGeneration(id);
  document.title = `MindBoard · ${generation.title}`;
  $('generation-kind').textContent = generationKindLabel(generation.kind);
  $('generation-title').textContent = generation.title;
  const date = formatDate(generation.created_at);
  $('generation-meta').textContent = `${date ? `${date} · ` : ''}Généré par ${generation.provider} (modèle ${generation.model})`;
  $('sources').replaceChildren(...generation.sources.map(sourceItem));
  $('sources-empty').hidden = generation.sources.length > 0;
  $('sections').replaceChildren(...generation.sections.map(sectionBlock));
  if (generation.kind === 'course') renderSteps(generation.sections);
  mountChange(generation);
  $('generation').hidden = false;
} catch (e) {
  $('status').textContent = e instanceof ApiError && e.status === 401
    ? 'Session absente ou expirée : connectez-vous depuis le popup de l\'extension.'
    : boardErrorMessage(e);
  $('status').className = 'error';
}
