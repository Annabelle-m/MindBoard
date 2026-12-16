# Composants

La feuille `styles.css` de l'extension est assemblée au build à partir de [extension/static/css/](../../extension/static/css/) : `tokens` (jetons), `base` (éléments et navigation), `components` (composants partagés), `popup`, `pages` (mise en page propre à une page).

## Composants écrits en TypeScript

| Composant | Fichier | Utilisé par |
| --- | --- | --- |
| Fenêtre (`openModal`) | `src/lib/modal.ts` | sources des favoris, confirmation de suppression, « Renommer » |
| Message de succès en haut à droite (`report`) | `src/lib/toast.ts` | toutes les pages sauf le popup |
| Confirmation d'une suppression (`askDelete`) | `src/lib/confirm.ts` | toutes les pages |
| Encart d'une catégorie, avec sa pagination (`categoryPanel`) | `src/lib/category-panel.ts` | bibliothèque |
| Playlist (`openPlaylist`) | `src/lib/playlist.ts` | whiteboard |
| Carte d'une page à lire (`mediaCard`) | `src/lib/ui.ts` | recommandations de l'accueil, Mes Favoris |
| « Cours » et « Résumé » (`generateButton`) | `src/lib/ui.ts` | fil d'attente, recommandations, Mes Favoris |
| Bouton réduit à son icône (`iconAction`) | `src/lib/ui.ts` | recommandations, Mes Favoris |
| Ligne d'article, vignette, menu « ⋮ » | `src/lib/article-row.ts` | accueil, bibliothèque, whiteboard |
| Choix de catégorie | `src/lib/category-picker.ts` | fil d'attente, recommandations, Mes Favoris |
| Navigation et compte | `src/lib/shell.ts` | toutes les pages sauf le popup |
| Choix du niveau, confirmation brève | `src/lib/level.ts`, `toast.ts` | pages et popup |

## Composants faits de classes CSS

Bouton (`.primary`, `.soft`, `.icon-button`), carte (`.panel`), en-tête de rubrique (`.section-header`), puces (`.category-chip`, `.chip`, `.segmented`), étiquettes (`.tag`, `.badge`), message (`.notice`, `[role="status"]`), état vide (`.library-empty`).

## Règle

Avant d'écrire un nouveau style ou un nouveau bloc, réutiliser le composant existant. Une valeur de couleur, de rayon ou de hauteur passe par une variable.
