// Ligne d'article commune à l'accueil et à la bibliothèque (design : composant ArticleRow).
import type { Article } from './articles';
import { GRAY, kindLabel, safeHref, type Category } from './board';
import { el, link } from './dom';
import { generationLink, type GenerationKind } from './generate';
import { generationKindLabel } from './generations';

const day = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' });

/** `actions` : boutons ou menu placés à droite. Titre et domaine viennent de pages non fiables : texte seulement. */
export function articleRow(article: Article, category?: Category, ...actions: HTMLElement[]): HTMLLIElement {
  const href = safeHref(article.url);
  const title = href ? link(href, 'article-title', article.title) : el('span', 'article-title', article.title);
  title.title = article.title; // titre complet au survol : il est coupé sur une ligne
  if (title instanceof HTMLAnchorElement) {
    title.target = '_blank';
    title.rel = 'noopener noreferrer';
  }
  const meta = [article.domain, day.format(new Date(article.created_at)), kindLabel(article.kind)].join(' · ');
  const row = el('li', 'article-row', tile(article, category), el('div', 'article-text', title, el('p', 'article-meta', meta)), badges(article, category));
  row.dataset.id = String(article.id);
  if (actions.length) row.append(el('div', 'article-actions', ...actions));
  return row;
}

/** Initiale du site, à la couleur de la catégorie. */
function tile(article: Article, category?: Category): HTMLElement {
  const box = el('span', 'tile', article.domain.replace(/^www\./, '').charAt(0).toUpperCase());
  box.setAttribute('aria-hidden', 'true');
  box.style.setProperty('--category', category?.color ?? GRAY);
  return box;
}

function badges(article: Article, category?: Category): HTMLElement {
  const box = el('div', 'badges');
  if (category) {
    const tag = el('span', 'tag', category.name);
    tag.style.setProperty('--category', category.color);
    box.append(tag);
  }
  for (const kind of ['summary', 'course'] satisfies GenerationKind[]) {
    const id = article.generations[kind];
    if (id) box.append(link(generationLink(id), `badge ${kind}`, generationKindLabel(kind)));
  }
  if (Object.keys(article.generations).length === 0) box.append(el('span', 'badge pending', 'En attente'));
  return box;
}
