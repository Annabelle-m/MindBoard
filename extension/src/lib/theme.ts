// Mode clair ou sombre (interface CA-33). Préférence de ce navigateur, commune au popup et à toutes les pages.
// localStorage, et non chrome.storage : la lecture est immédiate, donc la page ne s'affiche jamais un instant dans l'autre mode.
export type Theme = 'light' | 'dark';

export const THEME_KEY = 'theme';

/** Clair par défaut, et pour toute valeur inconnue. */
export const currentTheme = (): Theme => (localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light');

export function applyTheme(): void {
  document.documentElement.dataset.theme = currentTheme();
}

export function setTheme(theme: Theme): void {
  localStorage.setItem(THEME_KEY, theme);
  applyTheme();
}
