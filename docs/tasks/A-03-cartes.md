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
| CA-1 à CA-11 | `api/test/cards.test.ts` | passe |

## Notes et décisions

- **Chaque requête SQL est filtrée par `user_id`** : la carte d'un autre utilisateur donne exactement la même réponse 404 qu'une carte absente.
- **Les doublons et les catégories d'un autre utilisateur sont refusés par PostgreSQL** (`cards_user_url_key`, `cards_category_fk`). L'API traduit le nom de la contrainte en 409 ou 404, sans lecture préalable.
- **Point final du domaine retiré** : `linkedin.com.` désigne le même site que `linkedin.com` et contournerait sinon le blocage.
- **Hôtes refusés (400)** : adresse IPv6 ou nom avec un souligné, car `cards_domain_format` ne les accepte pas.
- **Longueur de l'URL mesurée après normalisation**, car l'encodage des accents l'allonge.
- **`PATCH` en une seule requête SQL fixe** : `COALESCE` garde les champs absents. `category_id` a son propre indicateur, car `null` y veut dire « déclasser ».
- **Contrat précisé** dans [api.md](../api.md) : `issue: "invalid_value"`, `category_id: null` accepté à la création, hôtes refusés.

## Reste à faire / validations à reprendre

- [ ] Fusionner A-01, puis A-02, puis cette branche.
- [ ] Relecture par l'autre membre.
- [ ] **À décider par le binôme : limite de 256 Ko par corps.** Problème observé : 100 000 caractères japonais (environ 300 Ko) donnent un 413. Résultat attendu selon CA-4 : accepté. 100 000 lettres accentuées passent. Proposition : 512 Ko dans `api.md`, `socle-api.md`, `src/app.ts` et `errors.test.ts`, puis refaire l'essai.
- [ ] À la fusion, avec l'accord du binôme : mettre à jour `docs/CURRENTS.md`.

## Preuves de recette

Contrôle du 15 décembre 2026, PostgreSQL 17 (Docker 29) :

- `npm test` : 110 tests passent, sous macOS avec Node 26 et sous Linux avec Node 22 après `npm ci` ; `npm run typecheck` sans erreur.
- Tests éprouvés : sans le filtre `user_id` sur la lecture, la liste ou la suppression, un test échoue à chaque fois. Même chose si `notlinkedin.com` est confondu avec `linkedin.com`.
- Vrai serveur : création 201 (fragment retiré), même page 409 avec `card_id`, `fr.linkedin.com` 422.
- Journaux du serveur : ni contenu de page, ni mot de passe.
