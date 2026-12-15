---
statut: en cours       # à faire | en cours | terminée
backlog: A-01
responsable: Annabelle (piste A)
branche: A-01-squelette-api
---

# A-01 - Squelette de l'API

## Objectif

Une API qui démarre, vérifie sa configuration, parle à PostgreSQL avec `veille_api` et dispose d'un harnais de tests. Toutes les routes suivantes s'appuient dessus.

## Dépendances

- D-01 (stack) : retenue.
- A-00 (base) : fusionnée. Recette rejouée sur macOS avant de commencer (voir preuves).

## Spécification liée

[socle-api.md](../specs/socle-api.md), CA-1 à CA-9. Route `GET /health` de [api.md](../api.md).

## Tests à écrire avant le développement

| Critère | Test | État |
| --- | --- | --- |
| CA-1 | `api/test/config.test.ts` | écrit |
| CA-2, CA-3, CA-9 | `api/test/health.test.ts` | écrit |
| CA-4, CA-5, CA-6 | `api/test/errors.test.ts` | écrit |
| CA-7 | `api/test/logs.test.ts` | écrit |
| CA-8 | `api/test/harness.test.ts` | écrit |

## Notes et décisions

## Reste à faire / validations à reprendre

- [ ] Développer jusqu'à ce que les tests passent.
- [ ] Relecture par l'autre membre.

## Preuves de recette
