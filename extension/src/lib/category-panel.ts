// Encart d'une catégorie, commun à l'accueil et à la bibliothèque (spec docs/specs/interface.md, CA-6, CA-21 et CA-22).
import type { Article, CategoryGroup } from './articles';
import { boardErrorMessage, GRAY, updateCategory, type Category } from './board';
import { el, link, say } from './dom';
import { shownIcon } from './category-icons';
import { icon, type IconName } from './icons';

interface PanelOptions {
  /** Niveau du titre dans la page. */
  heading: 'h2' | 'h3';
  row: (article: Article) => HTMLLIElement;
  /** Après un renommage : recharge les catégories et réaffiche la page. */
  onRenamed: () => Promise<void>;
  /** Pagination : nombre d'articles par page, et page affichée de chaque catégorie, gardée d'un affichage à l'autre. */
  paging?: { size: number; pages: Map<number | null, number> };
}

/** Nom, nombre d'articles, crayon, puis les articles, par pages si demandé. */
export function categoryPanel({ category, articles }: CategoryGroup, { heading, row, onRenamed, paging }: PanelOptions): HTMLElement {
  const name = category?.name ?? 'Sans catégorie';
  const image = category ? shownIcon(category) : 'folder';
  const header = el('header', '', ...(image ? [el('span', 'category-icon', icon(image))] : []),
    el('div', '', el(heading, '', link(`library.html?category=${category?.id ?? 'none'}`, '', name)), el('p', 'muted', `${articles.length} article${articles.length > 1 ? 's' : ''}`)));
  const list = el('ul', 'article-list');
  const box = el('section', 'library-panel', header, articles.length ? list : el('p', 'muted panel-empty', 'Aucun article dans cette catégorie.'));
  const size = paging?.size ?? articles.length;
  const count = Math.ceil(articles.length / (size || 1));
  const key = category?.id ?? null;
  const pages = pager(`Pages de « ${name} »`, count, (page) => show(page));
  function show(page: number): void {
    paging?.pages.set(key, page);
    list.replaceChildren(...articles.slice(page * size, (page + 1) * size).map(row));
    pages?.update(page);
  }
  if (articles.length) show(Math.min(paging?.pages.get(key) ?? 0, count - 1));
  if (pages) box.append(pages.element);
  box.style.setProperty('--category', category?.color ?? GRAY);
  box.setAttribute('aria-label', name);
  if (category) {
    box.dataset.category = String(category.id);
    header.append(iconButton('pencil', `Renommer la catégorie « ${name} »`, 'rename', () => editName(header, category, onRenamed)));
  }
  return box;
}

/** « Précédent, 2 / 3, suivant », centré en bas d'un encart. Rien s'il n'y a qu'une page. */
function pager(label: string, count: number, onGo: (page: number) => void): { element: HTMLElement; update: (page: number) => void } | null {
  if (count < 2) return null;
  let current = 0;
  const previous = iconButton('chevron', 'Page précédente', 'previous', () => onGo(current - 1));
  const next = iconButton('chevron', 'Page suivante', 'next', () => onGo(current + 1));
  const position = el('span', '');
  position.setAttribute('aria-live', 'polite');
  const element = el('nav', 'pager', previous, position, next);
  element.setAttribute('aria-label', label);
  return {
    element,
    update(page) {
      current = page;
      position.textContent = `${page + 1} / ${count}`;
      previous.disabled = page === 0;
      next.disabled = page === count - 1;
    },
  };
}

function iconButton(name: IconName, label: string, className: string, onClick?: () => void): HTMLButtonElement {
  const button = el('button', `icon-button ${className}`, icon(name));
  button.type = onClick ? 'button' : 'submit';
  button.title = label;
  button.setAttribute('aria-label', label);
  if (onClick) button.addEventListener('click', onClick);
  return button;
}

/** Remplace l'en-tête de l'encart par un champ. Entrée enregistre, Échap annule (CA-22). */
function editName(header: HTMLElement, category: Category, onRenamed: () => Promise<void>): void {
  const input = el('input');
  input.value = category.name;
  input.required = true;
  input.maxLength = 50;
  input.setAttribute('aria-label', 'Nom de la catégorie');
  const save = iconButton('check', 'Enregistrer', 'save-name');
  const cancel = () => {
    say();
    form.replaceWith(header);
    header.querySelector<HTMLButtonElement>('.rename')?.focus();
  };
  const form = el('form', 'rename-form', input, save, iconButton('close', 'Annuler', 'cancel', cancel));
  form.addEventListener('keydown', (event) => { if (event.key === 'Escape') cancel(); });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (save.disabled) return;
    if (input.value.trim() === category.name) return cancel();
    save.disabled = true;
    try {
      await updateCategory(category.id, { name: input.value });
      await onRenamed();
      say('Catégorie renommée.', 'ok');
    } catch (e) {
      say(boardErrorMessage(e)); // le champ reste ouvert pour corriger
      save.disabled = false;
    }
  });
  header.replaceWith(form);
  input.select();
}
