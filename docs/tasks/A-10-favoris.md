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
| CA-1 à CA-11 | `api/test/subscriptions.test.ts` | à écrire |
| CA-11 (lecture des flux) | `api/test/feeds.test.ts` | à écrire |
| CA-12 (détection du flux) | `extension/tests/feeds.test.ts` | à écrire |
| CA-13, CA-14 | `extension/tests/favorites.test.ts` | à écrire |

## Notes et décisions

Choix validés par Tom le 16 décembre :

- **Sources** : flux RSS et Atom, et chaînes YouTube par leur flux Atom public. Pas de X ni d'Instagram, sans flux public.
- **Détection** : dans le popup, l'extension lit le flux annoncé par la page (ou l'identifiant de la chaîne YouTube). Dans la page Favoris, une adresse collée peut être celle d'un flux ou d'un site : l'API y cherche le flux annoncé.
- **Lecture par l'API**, jamais par l'extension : la liste des domaines interdits s'applique, et aucun accès aux sites n'est demandé.
- **Pas de tâche planifiée** : rafraîchissement à l'ouverture de la page, si la dernière lecture date de plus de 30 minutes, et bouton « Actualiser ».
- **Pas de carte automatique** : mêmes actions que les recommandations (Cours, Résumé, Garder).
- **Schéma** : deux tables nouvelles, rien de changé aux autres. Script `db/maj/A-10-favoris.sql` pour une base déjà créée (Supabase), sans perte de données.

Sujets pour l'oral :

- **Transaction** : abonnement et premiers éléments écrits ensemble ; rafraîchissement (ajouts, date de lecture, purge au-delà de 30 par source) en une seule transaction, après la lecture des flux.
- **FK composite** `(subscription_id, user_id)` → `subscriptions (id, user_id)` : un élément ne peut appartenir qu'au propriétaire de son abonnement.
- **SSRF** : l'API lit une adresse donnée par l'utilisateur. Elle refuse les adresses privées au moment même de la connexion (résolution DNS vérifiée, redirections revérifiées), limite la taille et la durée, et le parseur XML refuse les entités externes.

## Reste à faire / validations à reprendre

- [ ] Relecture par Annabelle.
- [ ] Mettre à jour la base Supabase : exécuter `db/maj/A-10-favoris.sql`, puis rejouer `db/supabase/03-apres-schema.sql` ([procédure](../config/supabase.md#mettre-à-jour-une-base-déjà-créée)).
- [ ] Essai de bout en bout dans Chrome et Firefox : s'abonner depuis un blog et depuis une vidéo YouTube, ouvrir Mes Favoris, lancer un résumé.

## Preuves de recette
