---
statut: en cours       # à faire | en cours | terminée
backlog: A-04
responsable: Annabelle (piste A)
branche: A-04-categories
---

# A-04 - Catégories

## Objectif

Créer des catégories avec un nom et une couleur pour ranger ses cartes, les modifier et les supprimer sans perdre de cartes. Débloque B-07.

## Dépendances

A-02 et A-03 : fusionnées.

## Spécification liée

[categories.md](../specs/categories.md), CA-1 à CA-7 (CA-8 relève de B-07). Routes `/categories` de [api.md](../api.md). Ranger une carte passe par `PATCH /cards/:id` (A-03).

## Tests à écrire avant le développement

| Critère | Test | État |
| --- | --- | --- |
| CA-1 à CA-7 | `api/test/categories.test.ts` | passe |

## Notes et décisions

- **`card_count` est compté à chaque lecture**, sans colonne dédiée : une colonne à tenir à jour à chaque rangement ou suppression de carte pourrait devenir fausse.
- **PostgreSQL déclasse lui-même les cartes** d'une catégorie supprimée (`ON DELETE SET NULL (category_id)`). L'API n'écrit qu'un `DELETE`, sans risque de suppression à moitié faite.
- **Nom unique garanti par `categories_user_name_key`**, traduit en 409. « Veille » et « veille » sont deux noms différents, car ni la spec ni le schéma ne demandent d'ignorer la casse.
- **Tri par nom fait par PostgreSQL**, qui classe « école » entre « Art » et « Zoologie ».

## Reste à faire / validations à reprendre

- [ ] Relecture par l'autre membre.
- [ ] À la fusion, avec l'accord du binôme : mettre à jour `docs/CURRENTS.md` (A-01 à A-04).

## Preuves de recette

Contrôle du 15 décembre 2026, PostgreSQL 17 (Docker 29) :

- `npm test` : 142 tests passent, sous macOS avec Node 26 et sous Linux avec Node 22 après `npm ci` ; `npm run typecheck` sans erreur.
- Tests éprouvés : sans le filtre `user_id` sur la liste, la modification ou la suppression, un test échoue à chaque fois.
- Vrai serveur : création 201, même nom 409, carte rangée puis `card_count` à 1, catégorie supprimée 204 et sa carte conservée avec `category_id` à `null`.
