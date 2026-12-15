// Vue d'une génération (B-09, spec docs/specs/generation.md, CA-16) : generation.html?id=42.
// Titre, sources cliquables dans l'ordre, fournisseur et modèle, sections dans l'ordre.
// Le Markdown des sections est assaini par DOMPurify (lib/markdown.ts) ; tout le reste passe par textContent.
import { ApiError } from '../lib/api';
import { boardErrorMessage, safeHref } from '../lib/board';
import { formatDate, generationKindLabel, getGeneration, type Generation } from '../lib/generations';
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
  block.append(h2, body);
  return block;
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
  $('generation').hidden = false;
} catch (e) {
  $('status').textContent = e instanceof ApiError && e.status === 401
    ? 'Session absente ou expirée : connectez-vous depuis le popup de l\'extension.'
    : boardErrorMessage(e);
  $('status').className = 'error';
}
