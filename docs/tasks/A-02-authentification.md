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
| CA-1 à CA-8, CA-12 | `api/test/auth.test.ts` | passe |
| CA-13 | `api/test/config.test.ts` | passe |

## Notes et décisions

- **Routes protégées par défaut** : toute route déclarée dans le bloc `secured` de `src/app.ts` exige un jeton. Les cartes et catégories (A-03, A-04) s'y ajoutent et lisent `request.user`.
- **Le compte est relu en base à chaque requête** : un jeton dont le compte n'existe plus donne 401 (CA-12) au lieu d'une erreur 500 à la première écriture. Coût : une lecture par clé primaire.
- **Doublon d'email** : pas de lecture préalable, c'est `users_email_key` qui refuse. Deux inscriptions simultanées donnent bien un seul compte.
- **Email inconnu** : l'API vérifie quand même un hachage factice, pour que le temps de réponse ne révèle pas si le compte existe.
- **Algorithme imposé** à la vérification du jeton : un jeton `alg: none` ou HS512 est refusé.
- **Connexion avec un email mal formé** : 400 et non 401.
- **Contrat précisé** : les valeurs d'`issue` dans `details` sont listées dans [api.md](../api.md), pour les messages de B-02.
- **Test de A-01 modifié** : `config.test.ts` attend maintenant `jwtSecret`, car `JWT_SECRET` est devenu obligatoire (CA-13), comme annoncé dans A-01.
- **Limite à assumer à l'oral** : pas de limitation du nombre d'essais de connexion. Amélioration possible à ajouter au backlog (`@fastify/rate-limit`).

## Reste à faire / validations à reprendre

- [ ] Fusionner A-01 d'abord, puis cette branche.
- [ ] Relecture par l'autre membre, avec la piste B pour les valeurs d'`issue`.
- [ ] Après récupération de cette branche, chacun met dans son `.env` un `JWT_SECRET` d'au moins 32 caractères (`openssl rand -base64 32`).
- [ ] À la fusion, avec l'accord du binôme : mettre à jour `docs/CURRENTS.md`.

## Preuves de recette

Contrôle du 15 décembre 2026, PostgreSQL 17 (Docker 29) :

- `npm test` : 53 tests passent, sous macOS avec Node 26 et sous Linux avec Node 22 après `npm ci` ; `npm run typecheck` sans erreur.
- Tests éprouvés : sans algorithme imposé, le test du jeton HS512 échoue ; avec les champs inconnus acceptés, le test CA-3 échoue.
- Vrai serveur avec `curl` : inscription 201, `/me` 200 avec le jeton et 401 sans. Email inconnu et mauvais mot de passe : même réponse 401, 27 ms dans les deux cas.
- Journaux du serveur : ni mot de passe, ni email, ni jeton.
