---
statut: terminée
backlog: A-14
responsable: Annabelle
branche: A-14-neon-vercel
---

# A-14 - API sur Vercel et base sur Neon

## Objectif

Changer d'hébergement : l'API en ligne sur Vercel, reliée à la base Neon.

## Dépendances

A-01 : terminée. Base Neon prête (contrôlée le 22 décembre 2026).

## Spécification liée

[socle-api.md](../specs/socle-api.md), CA-10 et CA-11. Aucune route ne change dans [api.md](../api.md), seule l'adresse du serveur changera.

## Tests à écrire avant le développement

| Critère | Test | État |
| --- | --- | --- |
| CA-10 | `api/test/vercel.test.ts` | passe |
| CA-11 | `api/test/config.test.ts` | passe |

## Notes et décisions

- Fonction dédiée `api/api/index.ts` : la détection automatique de Fastify par Vercel choisit `src/app.ts`, qui ne démarre rien. Le renommer aurait touché 17 fichiers.
- `POSTGRES_SSL_CA=system` : pas de fichier de certificat à déposer chez l'hébergeur.
- Hôte Neon avec `-pooler` sur Vercel, où plusieurs instances peuvent ouvrir des connexions.
- La branche contient aussi le second admin facultatif ([admin.md](../specs/admin.md), CA-13).

## Reste à faire / validations à reprendre

Mis en place :

- [x] Base Neon : 17 tables, données de départ, droits de `veille_api` contrôlés, comptes admin créés.
- [x] Point d'entrée Vercel et `POSTGRES_SSL_CA=system` (CA-10 et CA-11), avec leurs tests.
- [x] Projet Vercel `mindboard-api` créé et relié au dépôt GitHub.
- [x] Variables et trois secrets saisis dans Vercel, pour Production et Preview.
- [x] Clés Gemini, OpenRouter et Groq dans Vercel et dans le `.env` ; les trois répondent en local (`scripts/test-llm-keys.mjs`).
- [x] Pages [neon.md](../config/neon.md) et [vercel.md](../config/vercel.md), `.env.example` à jour.
- [x] Adresse Vercel par défaut dans l'extension, ses tests, `docs/api.md` et le README ; ancien hébergeur retiré du dépôt.
- [x] API en ligne contrôlée sur `https://mindboard-api.vercel.app` : `/health`, connexion, carte et résumé.
- [x] Comptes admin en `@test.fr` supprimés de Neon le 23 décembre 2026, remplacés par le compte de la propriétaire.
- [x] A-14 ajoutée au backlog, `docs/CURRENTS.md` à jour.

À faire :

- [ ] Supprimer le service de l'ancien hébergeur dans son tableau de bord (à faire par la propriétaire).
- [x] Ancienne configuration de base retirée du dépôt, à la demande de la propriétaire (23 décembre).

## Preuves de recette

- 22 décembre 2026, macOS : 515 tests de l'API passent sur la base Docker ; `vercel build` réussit ; la fonction construite, lancée en local et reliée à Neon par le pooler, répond 200 sur `/health` et 401 sur `/cards` sans jeton et sur une connexion erronée.
- 23 décembre 2026, en ligne : inscription, connexion, carte et résumé faits depuis l'extension par la propriétaire, et retrouvés dans Neon.
