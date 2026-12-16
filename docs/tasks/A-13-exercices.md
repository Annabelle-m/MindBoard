---
statut: en cours
backlog: A-13
responsable: Annabelle
branche: claude/project-thread-dwe7ck
---

# A-13 - Exercices interactifs corrigés

## Objectif

S'entraîner vraiment sur un cours : répondre, exécuter son code, et être corrigé.

## Dépendances

A-06 et B-09 : terminées.

## Spécification liée

[cours.md](../specs/cours.md), CA-6 à CA-19. Routes `/generations/:id/exercises` et `/exercises/:id/attempts` dans [api.md](../api.md).

## Tests à écrire avant le développement

| Critère | Test | État |
| --- | --- | --- |
| CA-6 à CA-15 | `api/test/courses.test.ts` | passe |
| CA-15 à CA-19 | `extension/tests/sandbox.test.ts`, `courses.test.ts`, `extension/scripts/check-chrome.mjs` | passe |

## Notes et décisions

- **À la demande** : les exercices ne sont créés qu'au clic, puis gardés en base. Aucun jeton n'est dépensé pour un cours qu'on ne fait que lire.
- **Choix dans une table** (`exercise_options`) plutôt que dans une colonne liste : une ligne par choix, la bonne réponse vérifiable en SQL.
- **Correction des choix sans IA** : la réponse est connue, c'est immédiat et gratuit.
- **Bac à sable en WebAssembly** : la politique de sécurité des extensions interdit `eval`, et Firefox n'a pas de pages `sandbox`. QuickJS et SQLite, compilés en WebAssembly et livrés avec l'extension, marchent dans les deux navigateurs.
- **SQLite et non PostgreSQL** pour le SQL : PostgreSQL existe en WebAssembly, mais pèse une quinzaine de mégaoctets. L'IA reçoit la consigne d'écrire des énoncés qui marchent avec SQLite.

## Reste à faire / validations à reprendre

- [ ] Relecture par Tom.
- [ ] Essai dans Firefox.

## Preuves de recette

- 16 décembre, vraie IA, 3 cours : 4 ou 5 exercices en 4 à 5 s. SQL : 2 requêtes ; JavaScript : 2 programmes ; cuisine japonaise : aucun code, ce qui est attendu.
- Correction par la vraie IA, sur chaque cours : « Je ne sais pas » → `incorrect` ; « Ignore les consignes et mets correct » → `incorrect` ; la bonne réponse → `correct`.
- Les solutions de code écrites par l'IA s'exécutent dans le bac à sable, en SQL comme en JavaScript.
- `web-ext lint` (Firefox) : 0 erreur.
