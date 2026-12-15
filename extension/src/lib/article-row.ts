// Ligne d'article commune à l'accueil et à la bibliothèque (design : composant ArticleRow).
import type { Article } from './articles';
import { GRAY, deleteCard, kindLabel, safeHref, type Category } from './board';
import { el, link } from './dom';
import { generationLink, type GenerationKind } from './generate';
import { generationKindLabel } from './generations';
import { icon, type IconName } from './icons';
import type { Kind } from './page-support';
import { cardLink } from './save-card';

export const KIND_ICONS: Record<Kind, IconName> = { article: 'doc', documentation: 'book', video: 'play', post: 'chat' };
export const GENERATION_ICONS: Record<GenerationKind, IconName> = { summary: 'doc', course: 'bolt' };

const relative = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });
const fullDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' });

/** « Aujourd'hui », « Hier », « Il y a 3 jours »… en jours du calendrier. Jamais dans le futur, même si les horloges diffèrent. */
export function relativeDay(iso: string, now = new Date()): string {
  const midnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.max(0, Math.round((midnight(now) - midnight(new Date(iso))) / 86_400_000));
  const text = days < 7 ? relative.format(-days, 'day')
    : days < 30 ? relative.format(-Math.floor(days / 7), 'week')
    : days < 365 ? relative.format(-Math.floor(days / 30), 'month')
    : relative.format(-Math.floor(days / 365), 'year');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** `actions` : boutons ou menu placés à droite. Titre et domaine viennent de pages non fiables : texte seulement. */
export function articleRow(article: Article, category?: Category, ...actions: HTMLElement[]): HTMLLIElement {
  const href = safeHref(article.url);
  const title = href ? link(href, 'article-title', article.title) : el('span', 'article-title', article.title);
  title.title = article.title; // titre complet au survol : il est coupé sur une ligne
  if (title instanceof HTMLAnchorElement) {
    title.target = '_blank';
    title.rel = 'noopener noreferrer';
  }
  const meta = el('p', 'article-meta', `${article.domain} • ${relativeDay(article.created_at)}`);
  meta.title = `Enregistré le ${fullDate.format(new Date(article.created_at))}`;

  const row = el('li', 'article-row', thumbnail(article), el('div', 'article-text', title, meta), tags(article, category), badges(article));
  row.style.setProperty('--category', category?.color ?? GRAY);
  row.dataset.id = String(article.id);
  if (actions.length) row.append(el('div', 'article-actions', ...actions));
  return row;
}

/** Dessin à la couleur de la catégorie. L'angle varie d'un article à l'autre, pour les distinguer d'un coup d'œil. */
function thumbnail(article: Article): HTMLElement {
  const box = el('span', 'thumbnail', icon(KIND_ICONS[article.kind] ?? 'doc'));
  box.setAttribute('aria-hidden', 'true');
  box.style.setProperty('--angle', `${(article.id * 67) % 360}deg`);
  return box;
}

const tags = (article: Article, category?: Category) =>
  el('div', 'tags', ...(category ? [el('span', 'tag', category.name)] : []), el('span', 'tag kind', kindLabel(article.kind)));

function badges(article: Article): HTMLElement {
  const box = el('div', 'badges');
  for (const kind of ['summary', 'course'] satisfies GenerationKind[]) {
    const id = article.generations[kind];
    if (id) box.append(link(generationLink(id), `badge ${kind}`, icon(kind === 'summary' ? 'check' : 'bolt'), generationKindLabel(kind)));
  }
  if (!box.hasChildNodes()) box.append(el('span', 'badge pending', icon('clock'), 'En attente'));
  return box;
}

/** Menu « ⋮ ». <details> s'ouvre au clavier et au toucher sans code supplémentaire. */
export function actionMenu(label: string, ...items: HTMLElement[]): HTMLElement {
  const summary = el('summary', '', '⋮');
  summary.setAttribute('aria-label', label);
  return el('details', 'menu', summary, el('div', 'menu-items', ...items));
}

export function menuButton(text: string, className: string, onClick: () => void): HTMLButtonElement {
  const button = el('button', className, text);
  button.type = 'button';
  button.addEventListener('click', onClick);
  return button;
}

export function articleMenu(article: Article, onDeleted: () => void, onError: (error: unknown) => void): HTMLElement {
  const remove = menuButton('Supprimer', 'danger delete', async () => {
    if (!confirm(`Supprimer « ${article.title} » ? Les résumés et cours qui le citent sont conservés.`)) return;
    try {
      await deleteCard(article.id);
      onDeleted();
    } catch (e) {
      onError(e);
    }
  });
  return actionMenu(`Actions pour « ${article.title} »`, link(cardLink(article.id), '', 'Voir sur le whiteboard'), remove);
}

/** Un seul menu ouvert à la fois ; un clic ailleurs ou Échap le referme. */
export function closeMenusOnOutsideClick(): void {
  const close = (except?: Element | null) => {
    for (const open of document.querySelectorAll<HTMLDetailsElement>('.menu[open]')) if (open !== except) open.open = false;
  };
  document.addEventListener('click', (event) => close((event.target as Element).closest('.menu')));
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); });
}
