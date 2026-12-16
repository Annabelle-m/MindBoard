// Catégories dans les paramètres (B-12, CA-14) : créer, renommer, recolorer, supprimer.
import { report } from '../lib/toast';
import { askDelete } from '../lib/confirm';
import { boardErrorMessage, createCategory, deleteCategory, updateCategory, type Category } from '../lib/board';
import { CATEGORY_COLORS, nextColor } from '../lib/category-colors';
import { $, el } from '../lib/dom';
import { chooseIcon, iconChoice, shownIcon, type IconChoice } from '../lib/category-icons';
import { CATEGORY_GALLERY, categoryIcon, icon, type IconName } from '../lib/icons';
import { listCategories } from '../lib/save-card';

const dialog = $<HTMLDialogElement>('category-dialog');
const nameInput = $<HTMLInputElement>('category-dialog-name');
const colorInput = $<HTMLInputElement>('category-dialog-color');
const saveButton = $<HTMLButtonElement>('category-dialog-save');
let categories: Category[] = [];
/** Catégorie ouverte dans la fenêtre, ou null pour une nouvelle. */
let edited: Category | null = null;

function say(message = '', kind: 'ok' | 'error' = 'error'): void {
  report($('categories-status'), message, kind);
}

/** Affiche les catégories du compte, ou l'invitation à se connecter. */
export async function showCategories(connected: boolean): Promise<void> {
  $('categories-logged-out').hidden = connected;
  $('categories-panel').hidden = !connected;
  $('new-category').hidden = !connected;
  $('categories-count').hidden = !connected;
  say();
  if (connected) await refresh();
}

async function refresh(): Promise<void> {
  try {
    categories = await listCategories();
    $('categories-empty').hidden = categories.length > 0;
    $('categories-count').textContent = String(categories.length);
    $('settings-categories').replaceChildren(...categories.map(categoryItem));
  } catch (e) {
    say(boardErrorMessage(e));
  }
}

/** La ligne ouvre la personnalisation ; la corbeille est à part, toujours visible. */
function categoryItem(category: Category): HTMLElement {
  const image = shownIcon(category);
  const open = el('button', 'category-row edit', el('span', 'category-icon', image ? icon(image) : category.name.charAt(0).toUpperCase()),
    el('span', 'name', category.name), el('span', 'muted', `${category.card_count} article${category.card_count > 1 ? 's' : ''}`), icon('pencil'));
  open.type = 'button';
  open.title = 'Personnaliser';
  open.setAttribute('aria-label', `Personnaliser la catégorie « ${category.name} »`);
  open.addEventListener('click', () => openDialog(category));
  const bin = el('button', 'icon-button delete', icon('trash'));
  bin.type = 'button';
  bin.title = 'Supprimer';
  bin.setAttribute('aria-label', `Supprimer la catégorie « ${category.name} »`);
  bin.addEventListener('click', () => void remove(category));
  const item = el('li', '', open, bin);
  item.dataset.id = String(category.id);
  item.style.setProperty('--category', category.color);
  return item;
}

$('category-dialog-swatches').replaceChildren(...Object.entries(CATEGORY_COLORS).map(([color, name]) => {
  const swatch = el('button', 'color-swatch');
  swatch.type = 'button';
  swatch.value = color;
  swatch.title = name;
  swatch.setAttribute('aria-label', name);
  swatch.style.setProperty('--category', color);
  swatch.addEventListener('click', () => { colorInput.value = color; preview(); });
  return swatch;
}));

/** Aperçu en direct : la catégorie telle qu'elle sera, avant d'enregistrer. */
function preview(): void {
  const choice = selectedIcon();
  const image = choice === 'none' ? null : choice === 'auto' ? categoryIcon(nameInput.value) : choice;
  $('category-preview-icon').replaceChildren(image ? icon(image) : nameInput.value.trim().charAt(0).toUpperCase());
  dialog.style.setProperty('--category', colorInput.value);
  for (const swatch of $('category-dialog-swatches').querySelectorAll('button')) swatch.setAttribute('aria-pressed', String(swatch.value === colorInput.value));
}
colorInput.addEventListener('input', preview);
$('category-dialog-icons').addEventListener('change', preview);

/** Galerie : « Automatique » suit le nom saisi, « Aucune », puis toutes les icônes (CA-26). */
function showGallery(selected: IconChoice): void {
  const option = (value: IconChoice, label: string, content: Node | string) => {
    const input = el('input');
    input.type = 'radio';
    input.name = 'category-icon';
    input.value = value;
    input.checked = value === selected;
    input.setAttribute('aria-label', label);
    const choice = el('label', value === 'auto' || value === 'none' ? 'wide' : '', input, el('span', '', content, ...(value === 'auto' ? ['Automatique'] : [])));
    choice.title = label;
    return choice;
  };
  $('category-dialog-icons').replaceChildren(
    option('auto', 'Automatique, selon le nom', icon(categoryIcon(nameInput.value))),
    option('none', 'Aucune icône', 'Aucune'),
    ...Object.entries(CATEGORY_GALLERY).map(([name, label]) => option(name as IconName, label, icon(name as IconName))));
}
const selectedIcon = () =>
  ($('category-dialog-icons').querySelector<HTMLInputElement>('input:checked')?.value ?? 'auto') as IconChoice;
nameInput.addEventListener('input', () => {
  $('category-dialog-icons').querySelector('.wide svg')?.replaceWith(icon(categoryIcon(nameInput.value)));
  preview();
});

/** Même fenêtre pour créer et pour modifier (CA-25). Une nouvelle catégorie part de la première couleur libre et de l'icône automatique. */
function openDialog(category: Category | null): void {
  edited = category;
  nameInput.value = category?.name ?? '';
  colorInput.value = category?.color ?? nextColor(categories);
  $('category-dialog-title').textContent = category ? 'Personnaliser la catégorie' : 'Nouvelle catégorie';
  saveButton.textContent = category ? 'Enregistrer' : 'Créer';
  showGallery(category ? iconChoice(category.id) : 'auto');
  preview();
  $('category-dialog-error').textContent = '';
  dialog.showModal();
  nameInput.focus();
}

async function remove(category: Category): Promise<void> {
  if (!await askDelete(`Supprimer la catégorie « ${category.name} » ?`, `Ses ${category.card_count} carte(s) sont conservées et deviennent non rangées.`)) return;
  try {
    await deleteCategory(category.id);
    await chooseIcon(category.id, 'auto'); // oublie le choix
    await refresh();
    say('Catégorie supprimée.', 'ok');
  } catch (e) {
    say(boardErrorMessage(e));
  }
}

$('new-category').addEventListener('click', () => openDialog(null));
$('category-dialog-cancel').addEventListener('click', () => dialog.close());
$('category-dialog-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (saveButton.disabled) return;
  saveButton.disabled = true; // un double clic ne crée pas deux catégories
  const fields = { name: nameInput.value, color: colorInput.value };
  try {
    const saved = edited ? await updateCategory(edited.id, fields) : await createCategory(fields);
    await chooseIcon(saved.id, selectedIcon());
    dialog.close();
    await refresh();
    say(edited ? 'Catégorie modifiée.' : 'Catégorie créée.', 'ok');
    if (!edited) $('settings-categories').querySelector(`[data-id="${saved.id}"]`)?.classList.add('new');
  } catch (e) {
    $('category-dialog-error').textContent = boardErrorMessage(e); // la fenêtre reste ouverte pour corriger
  } finally {
    saveButton.disabled = false;
  }
});
