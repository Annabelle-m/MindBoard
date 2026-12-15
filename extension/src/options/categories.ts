// Catégories dans les paramètres (B-12, CA-14) : créer, renommer, recolorer, supprimer.
import { actionMenu, menuButton } from '../lib/article-row';
import { boardErrorMessage, createCategory, deleteCategory, updateCategory, type Category } from '../lib/board';
import { $, el } from '../lib/dom';
import { categoryIcon, icon } from '../lib/icons';
import { listCategories } from '../lib/save-card';

const dialog = $<HTMLDialogElement>('category-dialog');
const nameInput = $<HTMLInputElement>('category-dialog-name');
const colorInput = $<HTMLInputElement>('category-dialog-color');
/** Catégorie en cours de modification ; null pour une création. */
let edited: Category | null = null;

function say(message = '', kind: 'ok' | 'error' = 'error'): void {
  $('categories-status').textContent = message;
  $('categories-status').className = kind;
}

/** Affiche les catégories du compte, ou l'invitation à se connecter. */
export async function showCategories(connected: boolean): Promise<void> {
  $('categories-logged-out').hidden = connected;
  $('categories-panel').hidden = !connected;
  say();
  if (connected) await refresh();
}

async function refresh(): Promise<void> {
  try {
    const categories = await listCategories();
    $('categories-empty').hidden = categories.length > 0;
    $('settings-categories').replaceChildren(...categories.map(categoryItem));
  } catch (e) {
    say(boardErrorMessage(e));
  }
}

function categoryItem(category: Category): HTMLElement {
  const chip = el('span', 'category-chip', icon(categoryIcon(category.name)), el('span', 'name', category.name));
  const menu = actionMenu(`Actions pour « ${category.name} »`,
    menuButton('Modifier', 'edit', () => openDialog(category)),
    menuButton('Supprimer', 'danger delete', () => void remove(category)));
  const item = el('li', '', chip, menu);
  item.style.setProperty('--category', category.color);
  return item;
}

function openDialog(category: Category | null): void {
  edited = category;
  $('category-dialog-title').textContent = category ? 'Modifier la catégorie' : 'Créer une catégorie';
  nameInput.value = category?.name ?? '';
  colorInput.value = category?.color ?? '#d95204';
  $('category-dialog-error').textContent = '';
  dialog.showModal();
}

async function remove(category: Category): Promise<void> {
  if (!confirm(`Supprimer la catégorie « ${category.name} » ? Ses ${category.card_count} carte(s) sont conservées et deviennent non rangées.`)) return;
  try {
    await deleteCategory(category.id);
    await refresh();
    say('Catégorie supprimée.', 'ok');
  } catch (e) {
    say(boardErrorMessage(e));
  }
}

$('create-category').addEventListener('click', () => openDialog(null));
$('category-dialog-cancel').addEventListener('click', () => dialog.close());
$('category-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const fields = { name: nameInput.value, color: colorInput.value };
  try {
    await (edited ? updateCategory(edited.id, fields) : createCategory(fields));
    dialog.close();
    await refresh();
    say(edited ? 'Catégorie modifiée.' : 'Catégorie créée.', 'ok');
  } catch (e) {
    $('category-dialog-error').textContent = boardErrorMessage(e); // la fenêtre reste ouverte pour corriger
  }
});
