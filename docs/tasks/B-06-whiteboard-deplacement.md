---
statut: en cours       # relecture par la piste A
backlog: B-06
responsable: Tom (piste B)
branche: B-06-whiteboard-deplacement (travail fait sur claude/project-thread-r35lf4, PR commune B-05 à B-07)
---

# B-06 - Whiteboard : déplacement

## Objectif

Organiser son whiteboard en déplaçant les cartes à la souris. La nouvelle place est enregistrée et retrouvée au prochain chargement.

## Dépendances

- B-05 (affichage) : même PR. A-03 (`PATCH /cards/:id`) : fusionnée.

## Spécification liée

[docs/specs/whiteboard.md](../specs/whiteboard.md) **CA-3** et [docs/specs/cartes.md](../specs/cartes.md) **CA-14** : `PATCH` au relâchement, position retrouvée après rechargement, carte remise à sa place d'origine avec un message si l'API échoue.

## Tests à écrire avant le développement

| Critère | Test (fichier et nom) | État |
| --- | --- | --- |
| CA-3 (calcul, bornes, `PATCH`) | `extension/tests/board.test.ts` « B-06 » | passe |
| CA-3 dans le navigateur | `npm run check:chrome` (étapes « B-06 ») | passe sous Chromium, fausse API et vraie API |

## Notes et décisions

- **Événements `pointer`** (souris, stylet et tactile) avec capture du pointeur : la carte suit le curseur même s'il sort brièvement de la carte.
- **Clic ou déplacement** : sous 4 px de mouvement, l'appui est un clic qui ouvre le détail de la carte ; au-delà, c'est un déplacement.
- **Bornes** : positions entières de 0 à 100 000, comme dans le contrat d'API. Une carte lâchée au-delà du bord gauche ou haut est ramenée à 0.
- **Un seul `PATCH`**, au relâchement, avec `pos_x` et `pos_y` seulement. Pendant le glissement, rien n'est envoyé.
- **Échec** : la carte revient à la dernière position enregistrée et le message « La carte n'a pas pu être déplacée : … » s'affiche.

## Reste à faire / validations à reprendre

- [ ] Essai à la souris dans Firefox (Chromium vérifié automatiquement).
- [ ] Relecture par la piste A.

## Preuves de recette

Contrôle du 15 décembre 2026, environnement Linux de l'agent (Chromium de Playwright 1.63, PostgreSQL 16 local) :

- `npm test` : 112 tests passent (dont 4 pour B-06).
- `npm run check:chrome` : 34 contrôles passent avec la fausse API et avec la vraie API, dont 4 pour B-06 : un clic ouvre le détail, un glissement de (150, 100) enregistre (550, 400), position retrouvée après rechargement, serveur injoignable → message et carte revenue à (550, 400) sans changement en base.
