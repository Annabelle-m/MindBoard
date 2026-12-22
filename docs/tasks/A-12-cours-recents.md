---
statut: en cours
backlog: A-12
responsable: Annabelle
branche: claude/project-thread-dwe7ck
---

# A-12 - Cours récemment consultés

## Objectif

Reprendre un cours là où on l'a laissé, depuis l'accueil.

## Dépendances

A-06, B-09 et B-12 : terminées.

## Spécification liée

[cours.md](../specs/cours.md), CA-1 à CA-5. Routes `/generations/:id/progress` et `/courses/recent` dans [api.md](../api.md).

## Tests à écrire avant le développement

| Critère | Test | État |
| --- | --- | --- |
| CA-1 à CA-3 | `api/test/courses.test.ts` | passe |
| CA-4, CA-5 | `extension/tests/courses.test.ts`, `extension/scripts/check-chrome.mjs` | passe |

## Notes et décisions

- **Progression en base**, et non dans le navigateur : elle suit le compte, et la règle « ne recule jamais » tient dans la requête SQL (`GREATEST` dans un `ON CONFLICT DO UPDATE`).
- **Moitié lecture, moitié exercices** (demande d'Annabelle, 16 décembre) : un cours seulement parcouru affichait 100 %. La part des exercices est calculée à chaque lecture depuis les réponses : rien à tenir à jour, donc rien qui puisse devenir faux.
- « Mes catégories » quitte l'accueil : la bibliothèque les montre déjà toutes. Le choix des trois catégories de l'accueil disparaît avec l'encart.

## Reste à faire / validations à reprendre

- [ ] Relecture par Tom.
- [ ] Essai dans Firefox.

## Preuves de recette

- 16 décembre, navigateur Chromium et fausse API : un cours jamais ouvert, lu en trois fois, passe de 0 à 20 puis 50 %, puis à 100 % une fois tous les exercices faits.
- 16 décembre : tables ajoutées aux bases Docker et hébergée d'Annabelle, sans perte de données.
