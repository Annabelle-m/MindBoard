// Ligne d'article commune à l'accueil et à la bibliothèque (design : composant ArticleRow).
import { askDelete } from './confirm';
import type { Article } from './articles';
import { GRAY, deleteCard, kindLabel, safeHref, setCardCategory, type Category } from './board';
import { forgetImage } from './card-images';
import { el, link } from './dom';
import { generationLink, type GenerationKind } from './generate';
import { generationKindLabel } from './generations';
import { askNewTitle } from './rename-dialog';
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

/** Image de l'article (CA-29), posée sur un dessin à la couleur de la catégorie. L'angle varie d'un article à l'autre, pour les distinguer d'un coup d'œil. */
export function thumbnail(article: Pick<Article, 'id' | 'kind' | 'image'>): HTMLElement {
  const box = el('span', 'thumbnail', icon(KIND_ICONS[article.kind] ?? 'doc'));
  box.setAttribute('aria-hidden', 'true');
  box.style.setProperty('--angle', `${(article.id * 67) % 360}deg`);
  if (article.image) {
    const image = el('img');
    image.alt = '';
    image.loading = 'lazy';
    image.draggable = false; // sur le whiteboard, c'est la carte qu'on déplace
    image.referrerPolicy = 'no-referrer'; // le site de l'image ne sait pas d'où vient la demande
    image.addEventListener('error', () => image.remove()); // image disparue : le dessin reste
    image.src = article.image;
    box.append(image);
  }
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

/** Près du bas de la fenêtre, le menu s'ouvre vers le haut ; sans place non plus, la page défile pour le montrer. */
export function keepMenuVisible(menu: HTMLDetailsElement, summary: HTMLElement, list: HTMLElement): void {
  menu.addEventListener('toggle', () => {
    menu.classList.remove('up');
    if (!menu.open) for (const group of list.querySelectorAll('details')) group.open = false; // replié à la prochaine ouverture
    if (!menu.open || list.getBoundingClientRect().bottom <= innerHeight) return;
    if (summary.getBoundingClientRect().top - list.offsetHeight > 70) menu.classList.add('up');
    else list.scrollIntoView({ block: 'nearest' });
  });
}

/** Menu « ⋮ ». <details> s'ouvre au clavier et au toucher sans code supplémentaire. */
export function actionMenu(label: string, ...items: HTMLElement[]): HTMLElement {
  const summary = el('summary', '', '⋮');
  summary.setAttribute('aria-label', label);
  const list = el('div', 'menu-items', ...items);
  const menu = el('details', 'menu', summary, list);
  keepMenuVisible(menu, summary, list);
  return menu;
}

export function menuButton(text: string, className: string, onClick: () => void): HTMLButtonElement {
  const button = el('button', className, text);
  button.type = 'button';
  button.addEventListener('click', onClick);
  return button;
}

interface MenuOptions {
  categories: Category[];
  /** Après un changement de titre : `article.title` est déjà à jour. */
  onRenamed: () => void;
  /** Après un déplacement : `article.category_id` est déjà à jour. */
  onMoved: (name: string) => void;
  onDeleted: () => void;
  onError: (error: unknown) => void;
}

export function articleMenu(article: Article, { categories, onRenamed, onMoved, onDeleted, onError }: MenuOptions): HTMLElement {
  const remove = menuButton('Supprimer', 'danger delete', async () => {
    if (!await askDelete(`Supprimer « ${article.title} » ?`, 'Les résumés et cours qui le citent sont conservés.')) return;
    try {
      await deleteCard(article.id);
      await forgetImage(article.url);
      onDeleted();
    } catch (e) {
      onError(e);
    }
  });
  const rename = menuButton('Renommer', 'rename-card', async () => {
    rename.closest('details')!.open = false;
    const title = await askNewTitle(article);
    if (title === null) return;
    article.title = title;
    onRenamed();
  });
  return actionMenu(`Actions pour « ${article.title} »`, link(cardLink(article.id), '', 'Voir sur le whiteboard'), rename,
    ...(categories.length ? [moveList(article, categories, onMoved, onError)] : []), remove);
}

/** « Déplacer vers » : un clic déplie les catégories, celle de l'article cochée (CA-27). */
function moveList(article: Article, categories: Category[], onMoved: (name: string) => void, onError: (error: unknown) => void): HTMLElement {
  const choice = (id: number | null, name: string, color: string) => {
    const current = article.category_id === id;
    const button = menuButton('', 'move', async () => {
      button.disabled = true;
      try {
        await setCardCategory(article.id, id);
        article.category_id = id;
        onMoved(name);
      } catch (e) {
        button.disabled = false;
        onError(e);
      }
    });
    button.append(el('span', 'move-dot'), el('span', 'name', name), ...(current ? [icon('check')] : []));
    button.style.setProperty('--category', color);
    button.disabled = current;
    if (current) button.setAttribute('aria-current', 'true');
    return button;
  };
  const list = el('div', 'move-list', ...categories.map((c) => choice(c.id, c.name, c.color)), choice(null, 'Sans catégorie', GRAY));
  const group = el('details', 'move-group', el('summary', '', 'Déplacer vers', icon('chevron')), list);
  group.addEventListener('toggle', () => { if (group.open) group.parentElement?.scrollIntoView({ block: 'nearest' }); });
  return group;
}

/** Un seul menu ouvert à la fois ; un clic ailleurs ou Échap le referme. */
export function closeMenusOnOutsideClick(): void {
  const close = (except?: Element | null) => {
    for (const open of document.querySelectorAll<HTMLDetailsElement>('.menu[open]')) if (open !== except) open.open = false;
  };
  document.addEventListener('click', (event) => close((event.target as Element).closest('.menu')));
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); });
}
