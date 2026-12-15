---
statut: en cours       # relecture par la piste A, puis essai contre la vraie API (A-02)
backlog: B-02
responsable: Tom (piste B)
branche: B-02-connexion (travail fait sur claude/project-thread-r35lf4)
---

# B-02 - Connexion et inscription

## Objectif

Depuis le popup, créer un compte, se connecter et se déconnecter, avec des messages clairs en cas d'erreur. C'est la porte d'entrée de toutes les autres actions de l'extension.

## Dépendances

- B-01 (squelette) : fusionné le 15 décembre.
- A-02 (authentification côté API) : pas encore faite. B-02 utilise des réponses factices conformes à [api.md](../api.md) : `extension/scripts/fake-api.mjs` (`npm run fake-api`).

## Spécification liée

[docs/specs/auth.md](../specs/auth.md), critères côté extension **CA-9**, **CA-10** et **CA-11**. Routes : `POST /auth/register`, `POST /auth/login`, `GET /me` de [api.md](../api.md). Spec popup : CA-1 (sans jeton, seuls les formulaires) et CA-8 (`textContent`).

## Tests à écrire avant le développement

| Critère | Test (fichier et nom) | État |
| --- | --- | --- |
| CA-9 connexion, inscription, déconnexion | `extension/tests/auth.test.ts` | passe |
| CA-11 messages 400 / 401 / 409 | `extension/tests/auth.test.ts` | passe |
| CA-10 401 → jeton effacé | `extension/tests/api.test.ts` (B-01) | passe |
| CA-9, CA-10, CA-11 dans le navigateur | `npm run check:chrome` (étapes « B-02 ») | passe sous Chromium |

## Notes et décisions

- **Inscription puis connexion automatique** : après un 201, le popup appelle `/auth/login` avec les mêmes identifiants. L'utilisateur n'a pas à retaper son mot de passe.
- **Vérification du jeton à l'ouverture du popup** : `GET /me` affiche « Connecté en tant que … ». Si le jeton a expiré, le 401 l'efface et le popup revient aux formulaires (CA-10) au lieu d'échouer plus tard sur « Enregistrer ».
- **Message 400** : « Champs à corriger : email, mot de passe », construit à partir de `details[].field`. Sans détail exploitable, le message de l'API est affiché.
- **Validation dans le formulaire** : `required`, `minlength="8"`, longueurs maximales du contrat. Elle évite un aller-retour, mais l'API reste seule juge.
- **Double clic** : les boutons du formulaire sont désactivés pendant l'appel.
- **Fausse API** : en mémoire, jeton `factice-<id>` (pas un JWT). Elle sert aussi au contrôle automatique sous Chromium. Elle n'est pas incluse dans `dist/`.

## Reste à faire / validations à reprendre

- [ ] Essai manuel dans Firefox et Chrome avec `npm run fake-api` : inscription, déconnexion, connexion, mauvais mot de passe.
- [ ] Quand A-02 est fusionnée : refaire le parcours contre la vraie API.
- [ ] Relecture par la piste A.

## Preuves de recette

Contrôle du 15 décembre 2026, environnement Linux de l'agent (Node 22.23, Chromium de Playwright 1.63) :

- `npm test` : 36 tests passent (dont 9 pour B-02). `npm run typecheck` : aucune erreur.
- `npm run check:chrome` : 13 contrôles passent, dont inscription avec connexion automatique, déconnexion, 409 avec une autre casse d'email, 401 sur mauvais mot de passe, connexion, et jeton refusé par `/me` qui ramène aux formulaires.
