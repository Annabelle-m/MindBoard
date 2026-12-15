---
statut: en cours       # à faire | en cours | terminée
backlog: A-03
responsable: Annabelle (piste A)
branche: A-03-cartes
---

# A-03 - Cartes

## Objectif

Enregistrer un lien, retrouver ses cartes, les déplacer, les ranger et les supprimer. C'est la base du MVP (B-04, B-05, B-06) et la matière des résumés et cours (A-06).

## Dépendances

- A-02 : code terminé, relecture et fusion en attente. Cette branche part de `A-02-authentification` : ordre de fusion A-01, A-02, A-03.
- D-04 (contenu conservé) et D-05 (type `post`, domaines bloqués) : dans le schéma.

## Spécification liée

[cartes.md](../specs/cartes.md), CA-1 à CA-11 (CA-12 à CA-14 relèvent de la piste B). Routes `/cards` de [api.md](../api.md).

## Tests à écrire avant le développement

| Critère | Test | État |
| --- | --- | --- |
| CA-1 à CA-11 | `api/test/cards.test.ts` | écrit |

## Notes et décisions

## Reste à faire / validations à reprendre

- [ ] Développer jusqu'à ce que les tests passent.
- [ ] Relecture par l'autre membre.

## Preuves de recette
