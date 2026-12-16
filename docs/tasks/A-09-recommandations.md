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

[recommandations.md](../specs/recommandations.md), CA-1 à CA-23. Routes `/preferences` et `/recommendations` dans [api.md](../api.md).

## Tests à écrire avant le développement

| Critère | Test | État |
| --- | --- | --- |
| CA-1 à CA-5 | `api/test/preferences.test.ts` | passe (10) |
| CA-6 à CA-12, CA-16, CA-17, CA-19 à CA-23 | `api/test/recommendations.test.ts` | passe |
| génération CA-34, CA-35 | `api/test/generations.test.ts`, `llm.test.ts`, `profile.test.ts` | passe |
| génération CA-35, CA-36 | `extension/tests/language.test.ts`, `generations.test.ts`, `check-chrome.mjs` | passe |
| CA-13 à CA-16 | `extension/scripts/check-chrome.mjs` | passe, avec la fausse API |
| CA-13 à CA-16 (appels et messages) | `extension/tests/recommendations.test.ts` | passe |
| extraction CA-11 (PeerTube) | `extension/tests/peertube.test.ts` | passe |

## Notes et décisions

- **Pas de lien inventé** : un LLM seul invente des adresses. L'API cherche d'abord de vrais liens, l'IA ne renvoie que des numéros de cette liste.
- **Recherches sans clé** : PeerTube, Hacker News, Journal du hacker, HAL et Wikipédia ont une API publique gratuite. Les pages de résultats de Google, de Bing ou de YouTube ne sont pas lues : leurs conditions l'interdisent.
- **Sites vérifiés seulement** (demande d'Annabelle, 16 décembre) : table `trusted_domains`, 72 sites (institutions, universités, documentations officielles, presse). YouTube, DEV, Medium et WordPress sont exclus : n'importe qui y publie. La clé YouTube facultative a donc été retirée.
- **Pas de tâche planifiée** : le renouvellement se fait à l'ouverture de l'accueil. L'API n'a pas besoin de tourner en permanence.
- **Sujet central pour l'oral** : clé étrangère composite `(preference_id, user_id)`, unicité sans tenir compte des majuscules par un index sur `lower(name)`, et trois écritures dans une transaction.
- **Base déjà créée** : `db/maj/A-09-recommandations.sql` ajoute les deux tables sans effacer les données.

- **PeerTube** : ses pages ne contiennent presque aucun texte. L'extraction lit donc la description et les sous-titres par l'API du site, sinon un cours n'aurait eu aucune matière.
- **Amélioration proposée** : notifications (dans l'extension ou sur téléphone) à l'arrivée d'une proposition.

- **Économie de jetons** (demande d'Annabelle, 16 décembre) : 3 propositions au lieu de 3 par sujet, un seul sujet tiré au hasard, un renouvellement par jour au plus. Supprimer une proposition n'appelle pas l'IA. Une vidéo et un article ou post sont garantis par l'API, sans second appel, dès que le classement de l'IA en contient.
- **Conséquence** : un sujet ajouté après le renouvellement du jour n'est pris en compte que le lendemain.

- **Langue** (précisée par Annabelle, 16 décembre) : elle ne choisit pas les pages proposées, mais la langue dans laquelle l'IA écrit les résumés et les cours ([génération](../specs/generation.md), CA-34 à CA-36). Colonnes `users.language` et `generations.language`.
- **L'IA en expert** (demande d'Annabelle, 16 décembre) : elle nomme 5 incontournables du sujet, l'API les cherche un par un, puis l'IA classe les 10 meilleurs liens et l'API en garde 3. Toujours deux appels à l'IA. Conséquence : un lien non classé n'est plus ajouté d'office pour compléter (l'ancien test « la première vidéo trouvée » a changé avec la règle).
- **Sources reconnues, quel que soit le mot** (demande d'Annabelle, 16 décembre : « IA » ne donnait que des vidéos scolaires et une étude HAL) : l'IA nomme les grandes entreprises, médias et créateurs du domaine ; Wikipédia et Wikidata donnent leur site et leur chaîne officiels. Une liste fixe de chaînes a été essayée puis abandonnée : elle ne couvrait que les sujets prévus. Aucun changement du schéma.
- **Flux « vidéos les plus vues »** : `UULP` suivi de l'identifiant de la chaîne sans `UC`. Public et sans clé, mais non documenté par YouTube : s'il disparaît, les autres recherches continuent.
- **« Top 10 »** : c'est le classement de l'IA parmi les pages trouvées, aidé par les votes de Hacker News et les vues PeerTube. Aucune source publique ne donne de classement officiel par sujet.
- **Wikipédia et Wikidata** : toutes les pages dans une seule demande, car elles refusent les demandes rapprochées (429) ; une seconde tentative 2 s plus tard. Les articles cités par Wikipédia couvrent tous les domaines, là où Hacker News est surtout technique.
- **Limite** : les vidéos les plus vues d'une grande chaîne ne sont pas toujours ses meilleures (compilations de buts, cérémonies). YouTube n'offre pas de recherche sans clé ; une clé gratuite de son API permettrait de chercher des vidéos par incontournable.

## Reste à faire / validations à reprendre

- [ ] Relecture par Tom.
- [ ] Essai de bout en bout dans Chrome et Firefox avec un vrai compte : ajouter un sujet, attendre les propositions, lancer un cours.
- [ ] Relire la liste des sites vérifiés (`db/init/02-seed.sql`) et l'ajuster à deux.
- [ ] Supprimer la table `recommendation_languages` des bases Docker et Supabase d'Annabelle : elle vient d'un essai abandonné et ne sert plus.
- [x] Base Supabase mise à jour le 16 décembre (recommandations, puis langue et sites vérifiés). Pour une autre base déjà créée : [procédure](../config/supabase.md#mettre-à-jour-une-base-déjà-créée).

## Preuves de recette

- 16 décembre, base de test, vraies recherches et vraie IA, sujets « PostgreSQL », « cuisine japonaise » et « intelligence artificielle » : 8 propositions en 12 s (4 vidéos, 1 article, 2 posts, 1 documentation), toutes avec une adresse réelle. DEV a répondu 429 pour un des sujets : les autres recherches ont suffi.
- 16 décembre, nouvelle règle, mêmes conditions, 4 essais : à chaque fois 3 liens réels dont une vidéo et un ou deux articles ou posts, en 3,5 à 6,7 s ; sujets tirés : « intelligence artificielle » et « cuisine japonaise ».
- 16 décembre, sites vérifiés seulement, vraie IA, 6 sujets (PostgreSQL, cuisine japonaise, intelligence artificielle, randonnée, histoire romaine, cybersécurité) : 3 liens à chaque fois, tous sur des sites de la liste, avec une vidéo et un article, en 3 à 13 s.
- 16 décembre, vraie IA : résumé et cours en anglais, cours en allemand, à partir d'une source en français ; titres de phases conformes dans chaque langue.
- 16 décembre : tables ajoutées à la base de développement après sauvegarde ; mêmes nombres d'utilisateurs, de cartes, de catégories et de générations avant et après.
- 16 décembre, IA en expert, base de test, vraies recherches et vraie IA, 7 sujets (cuisine japonaise, PostgreSQL, histoire romaine, jazz, cybersécurité, design, football) : 3 liens à chaque fois dont une vidéo, en 3,5 à 4,5 s (32 s une fois, premier fournisseur trop lent). Exemples : « The man who discovered umami » (BBC), « Common mistakes in PostgreSQL » (1084 votes), « Kind of Blue », « Bauhaus ».
- 16 décembre, sources reconnues, base de test, vraies recherches et vraie IA : IA, football, mode, jardinage, finance et jeux vidéo donnent chacun 3 liens, dont une vidéo et un article, en 8 à 45 s. Exemples : « But what is a neural network? » (3Blue1Brown), « Deep Dive into LLMs like ChatGPT » (Andrej Karpathy), les conférences de Ben Bernanke (Federal Reserve), « 1858-2014 : Une histoire des défilés de mode » (Le Monde), « DOOM: Behind the Music » (Game Developers Conference).
- 16 décembre, avec la note de pertinence (CA-23), mêmes conditions : « LLM » donne 3Blue1Brown, Andrej Karpathy et l'histoire du Transformer (Wired) ; « IA », « cuisine japonaise » et « histoire romaine » ne proposent plus aucune vidéo scolaire.
