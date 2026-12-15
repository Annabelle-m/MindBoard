// Icône de chaque catégorie (CA-26) : automatique, choisie dans la galerie, ou aucune.
// Préférence d'affichage propre au compte, gardée par le navigateur comme les catégories favorites : la base n'a pas de colonne pour elle.
import type { Category } from './board';
import { CATEGORY_GALLERY, categoryIcon, type IconName } from './icons';
import { getCategoryIcons, setCategoryIcons } from './storage';

export type IconChoice = 'auto' | 'none' | IconName;

let account: number | null = null;
let choices: Record<string, string> = {};

/** Appelé par la navigation à chaque session, avant d'afficher la page. */
export async function loadCategoryIcons(userId: number): Promise<void> {
  choices = await getCategoryIcons(userId);
  account = userId;
}

/** Choix enregistré. Une icône retirée de la galerie redevient automatique. */
export function iconChoice(categoryId: number): IconChoice {
  const choice = choices[categoryId];
  return choice === 'none' || (choice !== undefined && choice in CATEGORY_GALLERY) ? (choice as IconChoice) : 'auto';
}

export async function chooseIcon(categoryId: number, choice: IconChoice): Promise<void> {
  if (account === null) return;
  const { [categoryId]: _previous, ...others } = choices;
  choices = choice === 'auto' ? others : { ...others, [categoryId]: choice };
  await setCategoryIcons(account, choices);
}

/** Icône à afficher, ou null si l'utilisateur n'en veut pas. */
export function shownIcon(category: Category): IconName | null {
  const choice = iconChoice(category.id);
  if (choice === 'none') return null;
  return choice === 'auto' ? categoryIcon(category.name) : choice;
}
