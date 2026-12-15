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
}

/** Nom, nombre d'articles, crayon, puis tous les articles. */
export function categoryPanel({ category, articles }: CategoryGroup, { heading, row, onRenamed }: PanelOptions): HTMLElement {
  const name = category?.name ?? 'Sans catégorie';
  const image = category ? shownIcon(category) : 'folder';
  const header = el('header', '', ...(image ? [el('span', 'category-icon', icon(image))] : []),
    el('div', '', el(heading, '', link(`library.html?category=${category?.id ?? 'none'}`, '', name)), el('p', 'muted', `${articles.length} article${articles.length > 1 ? 's' : ''}`)));
  const box = el('section', 'library-panel', header,
    articles.length ? el('ul', 'article-list', ...articles.map(row)) : el('p', 'muted panel-empty', 'Aucun article dans cette catégorie.'));
  box.style.setProperty('--category', category?.color ?? GRAY);
  box.setAttribute('aria-label', name);
  if (category) {
    box.dataset.category = String(category.id);
    header.append(iconButton('pencil', `Renommer la catégorie « ${name} »`, 'rename', () => editName(header, category, onRenamed)));
  }
  return box;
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
