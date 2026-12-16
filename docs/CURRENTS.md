# État du projet

<!-- Vue d'ensemble, mise à jour par le binôme à la fin d'une tâche, dans la branche de la tâche, juste avant la fusion. Un agent ne modifie ce fichier que sur demande explicite. Le détail de chaque tâche vit dans docs/tasks/. -->

MindBoard est une extension Chrome/Firefox qui enregistre des liens sur un whiteboard de veille, avec résumés et cours générés par IA, adossée à une API Node/TypeScript et à PostgreSQL. **Au 16 décembre, 15 h 30, tout le code est fusionné dans `main`** : les lots 1 à 4, l'espace admin et les fonctionnalités ajoutées en cours de route (recommandations, Mes Favoris, mot de passe oublié, cours suivis, exercices corrigés). Il reste surtout le README (E-04), les essais à la main dans Firefox et les relectures croisées.

Le projet a été redémarré le 15 décembre : la base du 14 décembre n'existe plus. Le schéma compte aujourd'hui 17 tables ([schéma relationnel](schema.md)). Décisions D-01 à D-06 : [lot-0-cadrage.md](tasks/lot-0-cadrage.md) ; specs dans [specs/](specs/) ; contrat d'API dans [api.md](api.md).

Références : [consigne](../Consignes.md), [règles de travail](../AGENTS.md), [backlog](BACKLOG.md), tâches dans [docs/tasks/](tasks/), README encore incomplet (E-04).

## Reprise

- **Fonctionnement** : le backlog liste tout ce qui reste à faire ; une tâche prise devient un fichier `docs/tasks/<ID>-<slug>.md` (modèle [000-modele.md](tasks/000-modele.md)) et une branche du même nom. L'agent ne modifie que le fichier de sa tâche. Ce fichier-ci est mis à jour par le binôme en fin de tâche.

- **Échéances** : développement du lundi 14 au jeudi 17 décembre 2026 midi, oral le jeudi 17 décembre de 15 h à 17 h. Des événements aléatoires peuvent modifier les priorités.

- **Stack** : extension WebExtensions (Manifest V3) pour Chrome et Firefox, API Node/TypeScript, PostgreSQL sous Docker Compose. Outils précis de l'API et de l'extension : décisions D-01 et D-02 du backlog.

- **LLM** (ordre revu le 15 décembre après essais, client développé en A-05) : trois fournisseurs gratuits en relais, au format d'API d'OpenAI. LLM 1 : `gemini-3.1-flash-lite` ; LLM 2 : `nvidia/nemotron-3.5-super-vl:free` chez OpenRouter, qui remplace Mistral ; LLM 3 : `openai/gpt-oss-120b` chez Groq, avec deux fois moins de contenu à cause de sa limite gratuite. Chacun met `GEMINI_MODEL=gemini-3.1-flash-lite` dans son `.env`. Un utilisateur pourra brancher son compte payant avec sa clé API, chiffrée en base et jamais renvoyée au navigateur (A-07). Mesures et détails : [docs/config/llm.md](config/llm.md). `node scripts/test-llm-keys.mjs` vérifie les clés du `.env`.

- **LLM, points ouverts (E-03)** : les trois fournisseurs répondent le 15 décembre, mais chacun peut être saturé par moments (OpenRouter : 50 demandes par jour). Chacun crée sa clé OpenRouter et met à jour son `.env` et sa base : voir [E-03](tasks/E-03-openrouter.md).

- **Base de données** : `cp .env.example .env` (remplacer les « change-me »), puis `docker compose up -d`. Recette SQL : `bash scripts/recette/recette-bdd.sh`. Les scripts de `db/init/` ne s'exécutent qu'à l'initialisation d'un volume vide ; après une modification, lancer une fois les scripts manquants de `db/maj/`, qui gardent les données, ou recréer le volume avec `docker compose down -v` (efface les données). `.gitattributes` force LF sur les `.sh` et `.sql`, sinon ils échouent dans le conteneur.

- **Base commune** : les deux membres utilisent la même base Supabase ([procédure](config/supabase.md)), à jour au 16 décembre, 15 h 30. Chacun lance son API en local. `.env` vise alors Supabase : pour les tests de l'API, qui demandent la base Docker `mindboard_test`, redonner les variables `POSTGRES_*` et `API_DB_*` de Docker.

- **Mettre à jour son poste après la fusion du 16 décembre** : `git pull`, puis `npm install` dans `api/` et dans `extension/`, `npm run build` dans `extension/`, recharger l'extension (sa politique de sécurité a changé) et relancer l'API.

- **Contrôle du 16 décembre 2026, 15 h 25, sur `main` (macOS, PostgreSQL 17)** : 451 tests de l'API, 309 tests de l'extension et 156 contrôles dans Chromium (`npm run check:chrome`, avec la fausse API) passent. Une base créée à neuf et une base mise à jour par `db/maj/` ont les mêmes colonnes, droits et contraintes. `web-ext lint` (Firefox) : 0 erreur, avant la fusion de Mes Favoris. Recette SQL rejouée sur la base de test : contraintes, droits de `veille_api` et transaction annulée.

- **Ce que fait l'application** :
  - *Enregistrer* : popup en un clic, articles, posts, vidéos YouTube et PeerTube avec leur transcription quand elle existe, ajout par adresse.
  - *Ranger* : bibliothèque par catégorie, whiteboard, catégories avec couleur et icône.
  - *Apprendre* : résumé concis ou détaillé, cours en trois phases, trois niveaux, cinq langues ; exercices à choix, écrits ou de code, corrigés ; JavaScript et SQL exécutés dans un bac à sable du navigateur ; progression des cours.
  - *Découvrir* : 3 recommandations par jour au plus, de sites vérifiés ; Mes Favoris, fil des flux RSS, Atom et YouTube suivis.
  - *Compte* : profil, mot de passe oublié par code de récupération, clé d'IA personnelle chiffrée, mode sombre, espace admin.

- **Reste à contrôler à la main** :
  - le parcours complet dans **Firefox** et dans Chrome, avec la vraie API et un vrai compte : enregistrer, résumer, générer un cours, faire un exercice de code, recevoir des recommandations, suivre un site ;
  - la validation visuelle des pages par le binôme ;
  - la relecture par chacun des tâches de l'autre, pour pouvoir tout expliquer à l'oral ;
  - la liste des 72 sites vérifiés (`db/init/02-seed.sql`), à confirmer à deux.

- **Points forts à montrer à l'oral** : la génération en une transaction après l'appel à l'IA (A-06) ; les clés étrangères composites `(id, user_id)` ; la progression calculée en SQL (A-12) ; les exercices et leurs choix en une transaction (A-13) ; l'unicité sans tenir compte des majuscules par un index sur `lower(name)` (A-09).

- **Imprévus** : noter ici chaque événement aléatoire annoncé et la réponse choisie (E-07). Aucun n'est noté au 16 décembre : à compléter par le binôme s'il y en a eu.

## Tâches

<!-- Une ligne par tâche prise, avec un lien vers son fichier. Cocher quand elle est fusionnée. Le statut détaillé vit dans le fichier de la tâche ; ce qui n'est pas encore pris reste dans le backlog. -->

| Piste | Responsable |
| --- | --- |
| A — API et base | Annabelle |
| B — Extension | Tom |

Lot 1 — Socle :

- [x] [A-00](tasks/A-00-base-de-donnees.md) · Base de données
- [x] [A-01](tasks/A-01-squelette-api.md) · Squelette de l'API
- [x] [A-02](tasks/A-02-authentification.md) · Authentification
- [x] [B-01](tasks/B-01-squelette-extension.md) · Squelette de l'extension
- [x] [B-02](tasks/B-02-connexion.md) · Connexion et inscription
- [x] [B-03](tasks/B-03-extraction.md) · Extraction du contenu

Lot 2 — Enregistrer et retrouver ses liens :

- [x] [A-03](tasks/A-03-cartes.md) · Cartes
- [x] [A-04](tasks/A-04-categories.md) · Catégories
- [x] [B-04](tasks/B-04-popup-enregistrer.md) · Popup « Enregistrer »
- [x] [B-05](tasks/B-05-whiteboard-affichage.md) · Whiteboard : affichage
- [x] [B-06](tasks/B-06-whiteboard-deplacement.md) · Whiteboard : déplacement
- [x] [B-07](tasks/B-07-whiteboard-categories.md) · Whiteboard : catégories

Lot 3 — Résumés et cours :

- [x] [A-05](tasks/A-05-client-llm.md) · Client LLM avec relais ([E-03](tasks/E-03-openrouter.md) : OpenRouter)
- [x] [A-06](tasks/A-06-generations.md) · Génération en transaction
- [x] [B-08](tasks/B-08-popup-generation.md) · Popup « Résumer » et « Cours »
- [x] [B-09](tasks/B-09-vue-generation.md) · Vue d'une génération
- [x] [B-10](tasks/B-10-whiteboard-multi-cartes.md) · Whiteboard : génération multi-cartes

Lot 4 — Clé API, compte et design :

- [x] [A-07](tasks/A-07-cle-llm.md) · Clé LLM de l'utilisateur
- [x] [B-11](tasks/B-11-options-cle-llm.md) · Page d'options : clé LLM
- [x] [A-08](tasks/A-08-profil.md) · Modifier et supprimer son compte
- [x] [B-12](tasks/B-12-design.md) · Design, accueil et bibliothèque
- [x] [B-13](tasks/B-13-profil.md) · Profil, navigation et mot de passe visible
- [x] [B-14](tasks/B-14-espace-admin.md) · Espace admin

Ajoutées le 16 décembre :

- [x] [A-09](tasks/A-09-recommandations.md) · Recommandations (Annabelle)
- [x] [A-10](tasks/A-10-favoris.md) · Mes Favoris : flux RSS, Atom et YouTube (Tom)
- [x] [A-11](tasks/A-11-mot-de-passe-oublie.md) · Mot de passe oublié (Tom)
- [x] [A-12](tasks/A-12-cours-recents.md) · Cours récemment consultés (Annabelle)
- [x] [A-13](tasks/A-13-exercices.md) · Exercices interactifs corrigés (Annabelle)

Une case cochée veut dire « code fusionné ». Les fichiers de tâche restent « en cours » tant que la relecture par l'autre membre et les essais à la main ne sont pas faits.

Prochaines tâches : **E-04 (README)**, puis R-03 (données de démonstration), R-04 (Firefox), R-05 (persistance) et E-06 (préparation de l'oral).

## TODO

<!-- Actions communes qui ne relèvent d'aucune tâche du backlog. -->

- [ ] Se mettre d'accord sur le fonctionnement backlog + fichiers de tâches et sur la règle de mise à jour de ce fichier.

- [ ] Supprimer la table `recommendation_languages` des bases d'Annabelle (Docker) et de Supabase : elle vient d'un essai abandonné et ne sert plus.

- [x] Choisir qui prend la piste A et la piste B, et le noter dans le tableau ci-dessus et dans le backlog.

- [x] Créer les dépôts local et distant, et pousser le cadrage (AGENTS.md, Consignes.md, docs/).

## VALIDATIONS

<!-- Contrôles exigés par la consigne, avec la tâche du backlog qui les porte. Cocher quand la preuve est dans le fichier de la tâche. -->

- [x] Compte PostgreSQL de l'API : opération autorisée acceptée, `DROP TABLE` refusé (contrôle du 15 décembre, rejouable avec `scripts/recette/recette-bdd.sh`).

- [x] Contraintes SQL : chaque règle enfreinte directement en SQL est refusée par PostgreSQL, avec la contrainte en cause identifiée (R-01). Rejoué le 16 décembre pour les 21 règles de la recette ; elle ne couvre pas encore les tables ajoutées depuis A-09.

- [ ] Persistance : données enregistrées depuis l'extension, conteneur PostgreSQL supprimé puis recréé, données retrouvées dans l'extension (R-05).

- [ ] Sécurité de l'API : appel hors extension avec une donnée invalide ou une ressource d'un autre utilisateur, refus (400 ou 404) et base inchangée (R-02). Couvert par les tests automatisés ; démonstration à la main à préparer pour l'oral.

- [x] Transaction : une erreur provoquée après la première écriture d'une génération ne laisse aucune modification en base (A-06). Preuve : `generations.test.ts`, CA-8, et recette SQL n° 3.

- [x] Ordre des sources : les tests vérifient la position de chaque source et section, pas seulement leur nombre (A-06). Preuve : `generations.test.ts`, CA-1.

- [x] Relais LLM : le LLM 1 échoue, le LLM 2 produit la génération et `generations` l'indique ; si tous échouent, 503 et base inchangée (A-05, A-06). Preuve : `llm.test.ts` et `generations.test.ts`, CA-3 et CA-5.

- [x] Clé API d'un utilisateur : chiffrée en base, renvoyée par aucune route, absente des journaux, utilisée en premier pour ses générations (A-07). Preuve : `llm-keys.test.ts`, CA-1 à CA-8.

- [ ] Démonstration : quelques résumés et cours déjà en base, en cas de quota épuisé ou de panne des fournisseurs (R-03).

- [ ] Multi-navigateurs : l'extension s'installe et fonctionne sous Chrome et sous Firefox (R-04).

- [ ] Un autre groupe lance le projet en suivant uniquement le README (E-04).

## BUGS

<!-- Bugs qui ne relèvent d'aucune tâche en cours : problème observé, résultat attendu, contrôle à effectuer. Les autres vont dans le fichier de leur tâche. -->

- **Déconnexion parfois immédiate avec plusieurs onglets ouverts.** Observé : une réponse 401 tardive, obtenue avec l'ancien jeton, efface le jeton d'une connexion qui vient d'aboutir (`extension/src/lib/api.ts`). Attendu : seul le jeton qui a servi à l'appel peut être effacé. Contrôle : se reconnecter pendant qu'un autre onglet charge ses données.
- **Recommandations sur un sujet rare** : la vidéo garantie peut s'éloigner du sujet, faute de vidéo sur les sites vérifiés.
