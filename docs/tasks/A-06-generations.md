---
statut: en cours       # à faire | en cours | terminée
backlog: A-06
responsable: Annabelle (piste A)
branche: A-06-generations
---

# A-06 - Génération en transaction

## Objectif

Créer un résumé ou un cours à partir d'une ou plusieurs cartes et l'enregistrer en entier ou pas du tout. C'est la transaction exigée par la consigne. Débloque B-08 et B-09.

## Dépendances

- A-03 : fusionnée. A-05 : code terminé, à fusionner avant cette branche si ce n'est pas déjà fait.

## Spécification liée

[generation.md](../specs/generation.md), CA-1 à CA-14, CA-22 et CA-23 (CA-15 à CA-17 relèvent de la piste B). Routes `/generations` de [api.md](../api.md).

## Tests à écrire avant le développement

| Critère | Test | État |
| --- | --- | --- |
| CA-1 à CA-14, CA-22, CA-23 | `api/test/generations.test.ts` | écrit |

## Notes et décisions

## Reste à faire / validations à reprendre

- [ ] Développer jusqu'à ce que les tests passent.
- [ ] Relecture par l'autre membre.

## Preuves de recette
