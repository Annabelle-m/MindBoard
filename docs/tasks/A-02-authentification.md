---
statut: en cours       # à faire | en cours | terminée
backlog: A-02
responsable: Annabelle (piste A)
branche: A-02-authentification
---

# A-02 - Authentification

## Objectif

Créer un compte, se connecter et protéger les routes suivantes : chaque requête est rattachée à un utilisateur vérifié.

## Dépendances

- A-01 : code terminé, relecture et fusion en attente. Cette branche part de `A-01-squelette-api`, à fusionner en premier.
- D-03 (JWT HS256 de 2 heures, argon2id) : retenue.

## Spécification liée

[auth.md](../specs/auth.md), CA-1 à CA-8, CA-12 et CA-13 (CA-9 à CA-11 relèvent de B-02). Routes `POST /auth/register`, `POST /auth/login` et `GET /me` de [api.md](../api.md).

## Tests à écrire avant le développement

| Critère | Test | État |
| --- | --- | --- |
| CA-1 à CA-8, CA-12 | `api/test/auth.test.ts` | écrit |
| CA-13 | `api/test/config.test.ts` | écrit |

## Notes et décisions

## Reste à faire / validations à reprendre

- [ ] Développer jusqu'à ce que les tests passent.
- [ ] Relecture par l'autre membre.

## Preuves de recette
