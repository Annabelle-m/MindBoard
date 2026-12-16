---
statut: en cours
backlog: A-10
responsable: Tom
branche: claude/project-thread-2e1vsl
---

# A-10 - Mes Favoris (abonnements RSS, Atom et YouTube)

## Objectif

L'utilisateur s'abonne à un site ou à une chaîne YouTube, et retrouve leurs derniers articles et vidéos sur une page « Mes Favoris », d'où il peut les garder, les résumer ou en faire un cours.

## Dépendances

A-03 (cartes), A-09 (recommandations, dont l'extension réutilise les actions) et B-12 (navigation) : terminées.

## Spécification liée

[favoris.md](../specs/favoris.md), CA-1 à CA-14. Routes `/subscriptions` et `/feed` dans [api.md](../api.md). Tables `subscriptions` et `feed_items` dans [schema.md](../schema.md).

## Tests à écrire avant le développement

| Critère | Test | État |
| --- | --- | --- |
| CA-1 à CA-10, CA-15 | `api/test/subscriptions.test.ts` | passe (28) |
| CA-1, CA-6, CA-11 (lecture des flux, adresses publiques) | `api/test/feeds.test.ts` | passe (8) |
| CA-12 (détection du flux), appels et messages | `extension/tests/feeds.test.ts` | passe (5) |
| CA-12 à CA-14 de bout en bout | essai Playwright avec la vraie API (voir Preuves) | passe |

## Notes et décisions

Choix validés par Tom le 16 décembre :

- **Sources** : flux RSS et Atom, et chaînes YouTube par leur flux Atom public. Pas de X ni d'Instagram, sans flux public.
- **Détection** : dans le popup, l'extension lit le flux annoncé par la page (ou l'identifiant de la chaîne YouTube). Dans la page Favoris, une adresse collée peut être celle d'un flux ou d'un site : l'API y cherche le flux annoncé.
- **Lecture par l'API**, jamais par l'extension : la liste des domaines interdits s'applique, et aucun accès aux sites n'est demandé.
- **Pas de tâche planifiée** : rafraîchissement à l'ouverture de la page, si la dernière lecture date de plus de 30 minutes, et bouton « Actualiser ».
- **Pas de carte automatique** : mêmes actions que les recommandations (Cours, Résumé, Garder).
- **Retours de Tom (16 décembre, après la première fusion)** : « Mes abonnements » en haut de la page ; chaque élément du fil peut être supprimé (CA-15). Un élément supprimé est **caché** (`feed_items.dismissed`), pas effacé : le flux le contient encore, et un rafraîchissement le recréerait sinon. Script `db/maj/A-10b-favoris-supprimer.sql` pour une base qui a déjà les tables.
- **Schéma** : deux tables nouvelles, rien de changé aux autres. Script `db/maj/A-10-favoris.sql` pour une base déjà créée (Supabase), sans perte de données.

Sujets pour l'oral :

- **Transaction** : abonnement et premiers éléments écrits ensemble ; rafraîchissement (ajouts, date de lecture, purge au-delà de 30 par source) en une seule transaction, après la lecture des flux.
- **FK composite** `(subscription_id, user_id)` → `subscriptions (id, user_id)` : un élément ne peut appartenir qu'au propriétaire de son abonnement.
- **SSRF** : l'API lit une adresse donnée par l'utilisateur. Elle refuse les adresses privées au moment même de la connexion (résolution DNS vérifiée, redirections revérifiées), limite la taille et la durée, et le parseur XML refuse les entités externes.

## Reste à faire / validations à reprendre

- [ ] Relecture par Annabelle.
- [ ] Mettre à jour la base Supabase : exécuter `db/maj/A-10-favoris.sql` (si pas encore fait), puis `db/maj/A-10b-favoris-supprimer.sql`, puis rejouer `db/supabase/03-apres-schema.sql` ([procédure](../config/supabase.md#mettre-à-jour-une-base-déjà-créée)).
- [ ] Essai de bout en bout dans Chrome et Firefox sur de vrais sites : s'abonner depuis un blog et depuis une vidéo YouTube, ouvrir Mes Favoris, lancer un résumé.
- [ ] **YouTube, à vérifier sur le vrai site** : la chaîne d'une vidéo est lue dans les données de la page (`videoDetails`), vérifiées contre l'identifiant de la vidéo affichée. Si YouTube change ce format, le popup envoie l'adresse de la vidéo et l'API la relit ; depuis l'Europe, YouTube peut alors répondre par sa page de consentement (`NO_FEED`). Résultat attendu : « Abonné » depuis une vidéo et depuis la page d'une chaîne.
- [ ] `check:chrome` : « aucune erreur dans les pages » échoue déjà sur `main` (gestionnaire inline bloqué par la CSP dans la vue d'une génération) ; « A-09 CA-15 garder » échoue une fois sur deux, avec ou sans cette tâche. Sans lien avec A-10, à reprendre à part.

## Preuves de recette

- 16 décembre, base locale PostgreSQL 16 recréée depuis `db/init/` : API 394 tests, extension 290 tests, au vert.
- 16 décembre : `db/maj/A-10-favoris.sql` appliqué à une base créée avec le schéma de `main` (A-09) : tables ajoutées sans erreur ; rejoué, il échoue sur `relation "subscriptions" already exists` sans rien modifier.
- 16 décembre, essai Playwright (Chromium, vraie API, faux blog local) : popup « S'abonner » sur une page qui annonce un flux, « Abonné » au rechargement, bouton grisé sans flux ; Mes Favoris : 5 éléments du plus récent au plus ancien, filtre par source, « Garder » crée la carte et marque l'élément, « Actualiser », désabonnement (4 éléments restent en base), pas de débordement à 800 px. Aucune erreur dans les pages. Captures : `a10-favoris/` dans les fichiers du projet.
- 16 décembre, retours de Tom : API 396 tests au vert ; `A-10b-favoris-supprimer.sql` appliqué deux fois à une base au schéma précédent, sans erreur ni perte (la seconde fois sans effet) ; essai Playwright : « Mes abonnements » au-dessus du fil, élément supprimé absent après « Actualiser », aucune erreur dans les pages.
