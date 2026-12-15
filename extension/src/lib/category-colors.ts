// Couleurs proposées pour les catégories, avec leur nom lisible.
import type { Category } from './board';

export const CATEGORY_COLORS: Record<string, string> = {
  '#d95204': 'Orange', '#c2410c': 'Brique', '#b4325f': 'Framboise', '#8a4fb0': 'Violet', '#3366cc': 'Bleu', '#0e7c86': 'Turquoise', '#2a8a5a': 'Vert', '#9a7400': 'Ocre',
};

/** Première couleur encore libre, pour distinguer les catégories sans rien demander. */
export function nextColor(categories: Category[]): string {
  const palette = Object.keys(CATEGORY_COLORS);
  return palette.find((color) => !categories.some((c) => c.color === color)) ?? palette[categories.length % palette.length]!;
}
