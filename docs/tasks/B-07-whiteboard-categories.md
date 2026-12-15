---
statut: en cours       # relecture par la piste A
backlog: B-07
responsable: Tom (piste B)
branche: B-07-whiteboard-categories (travail fait sur claude/project-thread-r35lf4, PR commune B-05 à B-07)
---

# B-07 - Whiteboard : catégories

## Objectif

Ranger ses cartes par catégorie depuis le whiteboard : créer, renommer, recolorer et supprimer une catégorie, ranger une carte, et filtrer le whiteboard.

## Dépendances

- B-05 (affichage) : même PR. A-04 (catégories) et A-03 (`PATCH /cards/:id` avec `category_id`) : fusionnées.

## Spécification liée

[docs/specs/whiteboard.md](../specs/whiteboard.md) **CA-4** (filtres) et **CA-5** (créer, renommer, recolorer, supprimer sans rechargement ; cartes conservées en gris). [docs/specs/categories.md](../specs/categories.md) **CA-8**. Routes : `GET`, `POST /categories`, `PATCH`, `DELETE /categories/:id`, `PATCH /cards/:id`.

## Tests à écrire avant le développement

| Critère | Test (fichier et nom) | État |
| --- | --- | --- |
| CA-4, CA-5 (filtres, compteurs, appels, messages) | `extension/tests/board.test.ts` « B-07 » | passe |
| CA-4, CA-5 dans le navigateur | `npm run check:chrome` (étapes « B-07 ») | passe sous Chromium, fausse API et vraie API |

## Notes et décisions

- **Barre latérale** : « Toutes », « Non rangées », puis chaque catégorie avec sa couleur et son nombre de cartes. Un clic filtre le whiteboard ; ✎ ouvre un petit formulaire (nom, couleur) ; × supprime après confirmation.
- **Filtrage côté extension** : toutes les cartes sont déjà chargées, le filtre est donc instantané et n'appelle pas `GET /cards?category_id=`. Les compteurs sont calculés sur ces cartes.
- **Ranger une carte** : liste « Catégorie » dans le détail de la carte (« Non rangée » pour déclasser).
- **Ordre des catégories** : après chaque création ou modification, la liste est relue avec `GET /categories`, qui la renvoie triée par nom.
- **Suppression** : la confirmation indique le nombre de cartes concernées et rappelle qu'elles sont conservées. Après le 204, ses cartes passent en non rangées dans l'affichage, comme dans la base.
- **Messages** : 409 → « Une catégorie porte déjà ce nom. » ; 400 sur le nom → « Le nom doit faire de 1 à 50 caractères. » ; 400 sur la couleur → « La couleur doit être au format #rrggbb. » En cas d'erreur, le formulaire de modification reste ouvert pour corriger.
- **Couleur** : sélecteur natif `<input type="color">`, qui produit toujours `#rrggbb`.

## Reste à faire / validations à reprendre

- [ ] Contrôle visuel par les propriétaires (captures jointes à la PR) et essai dans Firefox.
- [ ] Relecture par la piste A.

## Preuves de recette

Contrôle du 15 décembre 2026, environnement Linux de l'agent (Chromium de Playwright 1.63, PostgreSQL 16 local) :

- `npm test` : 120 tests passent (dont 8 pour B-07). `npm run typecheck` : aucune erreur. `npm run lint:firefox` : 0 erreur.
- `npm run check:chrome` : 40 contrôles passent avec la fausse API et avec la vraie API, dont 6 pour B-07 : création, rangement (couleur et compteur à jour, `category_id` en base), filtres par catégorie, « Non rangées » et « Toutes », nom déjà pris refusé, renommage et recoloration visibles sans rechargement, suppression (carte conservée, grise, `category_id` à `null`).
