// Chargé dans l'en-tête de chaque page, avant les styles : pose le mode choisi, puis suit un changement fait dans un autre onglet (CA-33).
import { applyTheme, THEME_KEY } from './lib/theme';

applyTheme();
addEventListener('storage', (event) => {
  if (event.key === THEME_KEY || event.key === null) applyTheme();
});
