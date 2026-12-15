// Liste déroulante des catégories, avec leur icône et leur couleur (spec docs/specs/interface.md, CA-31).
// Elle ne fait que choisir : c'est la page qui enregistre, au moment voulu.
import { keepMenuVisible } from './article-row';
import { boardErrorMessage, createCategory, type Category } from './board';
import { nextColor } from './category-colors';
import { shownIcon } from './category-icons';
import { el } from './dom';
import { icon } from './icons';

interface PickerOptions {
  /** Pour les lecteurs d'écran : à quoi sert ce choix. */
  label: string;
  categories: Category[];
  chosen: number | undefined;
  onChoose: (category: Category) => void;
  /** Une catégorie vient d'être créée : elle est aussi choisie. */
  onCreated: (category: Category) => void;
}

function tile(category: Category): HTMLElement {
  const image = shownIcon(category);
  const box = el('span', 'filter-icon', image ? icon(image) : category.name.charAt(0).toUpperCase());
  box.style.setProperty('--category', category.color);
  return box;
}

export function categoryPicker({ label, categories, chosen, onChoose, onCreated }: PickerOptions): HTMLElement {
  const current = categories.find((c) => c.id === chosen);
  const summary = el('summary', '', ...(current ? [tile(current)] : [icon('folder')]),
    el('span', 'name', current?.name ?? 'Choisir une catégorie'), icon('chevron'));
  summary.setAttribute('aria-label', `${label} : ${current?.name ?? 'à choisir'}`);

  const options = categories.map((category) => {
    const option = el('button', 'category-option', tile(category), el('span', 'name', category.name), ...(category.id === chosen ? [icon('check')] : []));
    option.type = 'button';
    option.setAttribute('aria-pressed', String(category.id === chosen));
    option.addEventListener('click', () => onChoose(category));
    return option;
  });

  const input = el('input');
  input.placeholder = 'Nouvelle catégorie…';
  input.required = true;
  input.maxLength = 50;
  input.autocomplete = 'off';
  input.setAttribute('aria-label', 'Nom de la nouvelle catégorie');
  const add = el('button', 'primary', icon('plus'));
  add.type = 'submit';
  add.title = 'Créer et choisir';
  add.setAttribute('aria-label', 'Créer et choisir cette catégorie');
  const error = el('p', 'error');
  error.setAttribute('role', 'alert');
  const form = el('form', 'category-option-new', input, add);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (add.disabled) return;
    add.disabled = true;
    try {
      onCreated(await createCategory({ name: input.value, color: nextColor(categories) }));
    } catch (e) {
      error.textContent = boardErrorMessage(e);
      add.disabled = false;
    }
  });

  const list = el('div', 'menu-items', ...(options.length ? [el('div', 'category-options', ...options)] : []), form, error);
  const picker = el('details', `menu category-picker${current ? ' chosen' : ''}`, summary, list);
  keepMenuVisible(picker, summary, list);
  return picker;
}
