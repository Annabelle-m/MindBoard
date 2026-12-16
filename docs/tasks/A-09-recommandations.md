---
statut: en cours
backlog: A-09
responsable: Annabelle
branche: claude/project-thread-dwe7ck
---

# A-09 - Recommandations sur l'accueil

## Objectif

Proposer à l'utilisateur, sur l'accueil, de vrais liens (vidéo, article, post, documentation) sur les sujets qu'il a renseignés dans son profil, au rythme qu'il a choisi.

## Dépendances

A-05 (client LLM), B-12 (accueil) et B-13 (profil) : terminées.

## Spécification liée

[recommandations.md](../specs/recommandations.md), CA-1 à CA-16. Routes `/preferences` et `/recommendations` dans [api.md](../api.md).

## Tests à écrire avant le développement

| Critère | Test | État |
| --- | --- | --- |
| CA-1 à CA-5 | `api/test/preferences.test.ts` | passe (10) |
| CA-6 à CA-12 | `api/test/recommendations.test.ts` | passe (16) |
| CA-13 à CA-16 | `extension/scripts/check-chrome.mjs` | passe, avec la fausse API |
| CA-13 à CA-16 (appels et messages) | `extension/tests/recommendations.test.ts` | passe |
| extraction CA-11 (PeerTube) | `extension/tests/peertube.test.ts` | passe |

## Notes et décisions

- **Pas de lien inventé** : un LLM seul invente des adresses. L'API cherche d'abord de vrais liens, l'IA ne renvoie que des numéros de cette liste.
- **Recherches sans clé** : Wikipédia, Hacker News, DEV et PeerTube ont une API publique gratuite. YouTube exige une clé Google (`YOUTUBE_API_KEY`), donc facultative. Les pages de résultats de Google, de Bing ou de YouTube ne sont pas lues : leurs conditions l'interdisent.
- **Pas de tâche planifiée** : le renouvellement se fait à l'ouverture de l'accueil. L'API n'a pas besoin de tourner en permanence.
- **Sujet central pour l'oral** : clé étrangère composite `(preference_id, user_id)`, unicité sans tenir compte des majuscules par un index sur `lower(name)`, et trois écritures dans une transaction.
- **Base déjà créée** : `db/maj/A-09-recommandations.sql` ajoute les deux tables sans effacer les données.

- **PeerTube** : ses pages ne contiennent presque aucun texte. L'extraction lit donc la description et les sous-titres par l'API du site, sinon un cours n'aurait eu aucune matière.
- **Amélioration proposée** : notifications (dans l'extension ou sur téléphone) à l'arrivée d'une proposition.

## Reste à faire / validations à reprendre

- [ ] Relecture par Tom.
- [ ] Essai de bout en bout dans Chrome et Firefox avec un vrai compte : ajouter un sujet, attendre les propositions, lancer un cours.
- [ ] Choisir si l'on ajoute une clé YouTube (gratuite) : sans elle, les vidéos viennent surtout de PeerTube.
- [ ] Mettre à jour la base Supabase si le binôme l'utilise : [procédure](../config/supabase.md#mettre-à-jour-une-base-déjà-créée).

## Preuves de recette

- 16 décembre, base de test, vraies recherches et vraie IA, sujets « PostgreSQL », « cuisine japonaise » et « intelligence artificielle » : 8 propositions en 12 s (4 vidéos, 1 article, 2 posts, 1 documentation), toutes avec une adresse réelle. DEV a répondu 429 pour un des sujets : les autres recherches ont suffi.
- 16 décembre : tables ajoutées à la base de développement après sauvegarde ; mêmes nombres d'utilisateurs, de cartes, de catégories et de générations avant et après.

