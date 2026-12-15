---
statut: en cours       # relecture par la piste A
backlog: B-05
responsable: Tom (piste B)
branche: B-05-whiteboard-affichage (travail fait sur claude/project-thread-r35lf4, PR commune B-05 à B-07)
---

# B-05 - Whiteboard : affichage

## Objectif

Voir toutes ses cartes sur le whiteboard, à leur position, avec leur titre, leur domaine, leur type et la couleur de leur catégorie. Ouvrir la page d'origine, supprimer une carte, et comprendre quoi faire quand le whiteboard est vide.

## Dépendances

- B-02 (connexion), B-04 (le lien « Ouvrir la carte » du popup) : fusionnées.
- A-03 (cartes) et A-04 (catégories) : fusionnées.

## Spécification liée

[docs/specs/whiteboard.md](../specs/whiteboard.md) : **CA-1** (position, titre, domaine, type, couleur, gris si non rangée), **CA-2** (état vide), **CA-6** (suppression confirmée), **CA-9** (`textContent`). [docs/specs/cartes.md](../specs/cartes.md) : **CA-13**. Routes : `GET /cards`, `DELETE /cards/:id`, `GET /categories`.

Hors périmètre : CA-7 (résumés et cours d'une carte, B-09).

## Tests à écrire avant le développement

| Critère | Test (fichier et nom) | État |
| --- | --- | --- |
| CA-1, CA-6 (logique) | `extension/tests/board.test.ts` « B-05 » | passe |
| CA-1, CA-2, CA-6, CA-9 dans le navigateur | `npm run check:chrome` (étapes « B-05 ») | passe sous Chromium, fausse API et vraie API |

## Notes et décisions

- **Gris des cartes non rangées** : `#9ca3af`, plus clair que la couleur par défaut d'une catégorie (`#6b7280`), pour qu'une carte rangée dans une catégorie sans couleur choisie ne se confonde pas avec une carte non rangée.
- **Surface** : au moins 2000 × 1200 px, agrandie pour couvrir la carte la plus éloignée plus 600 px ; le whiteboard défile.
- **Détail d'une carte** : un clic ouvre un panneau à droite (titre, domaine, type, lien « Ouvrir la page », « Supprimer la carte »). Le lien n'est créé que pour une URL `http` ou `https`.
- **Suppression** : confirmation par `confirm()`, qui rappelle que les résumés et cours qui citent la carte sont conservés (décision du 15 décembre).
- **Lien du popup** : `whiteboard.html?card=42` sélectionne la carte, ouvre son détail et la fait défiler au centre.
- **Session expirée** : un 401 efface le jeton et la page affiche « connectez-vous depuis le popup » (comportement de B-01).

## Reste à faire / validations à reprendre

- [ ] Contrôle visuel par les propriétaires (captures jointes à la PR) et essai dans Firefox.
- [ ] Relecture par la piste A.

## Preuves de recette

Contrôle du 15 décembre 2026, environnement Linux de l'agent (Node 22.23, Chromium de Playwright 1.63, PostgreSQL 16 local initialisé avec `db/init/`) :

- `npm test` : 108 tests passent (dont 7 pour B-05).
- `npm run check:chrome` : 30 contrôles passent avec la fausse API et avec la vraie API, dont 8 pour B-05 : carte rangée avec la couleur de sa catégorie, carte non rangée à (400, 300) en gris, titre contenant du HTML affiché tel quel, `?card=` qui ouvre le détail, suppression annulée puis confirmée (404 ensuite), état vide.
