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
| CA-1 à CA-7 | `api/test/categories.test.ts` | écrit |

## Notes et décisions

## Reste à faire / validations à reprendre

- [ ] Développer jusqu'à ce que les tests passent.
- [ ] Relecture par l'autre membre.

## Preuves de recette
