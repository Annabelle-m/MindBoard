# État du projet

<!-- Vue d'ensemble, mise à jour par le binôme à la fin d'une tâche, dans la branche de la tâche, juste avant la fusion. Un agent ne modifie ce fichier que sur demande explicite. Le détail de chaque tâche vit dans docs/tasks/. -->

Le code des lots 1 et 2 est fusionné : depuis l'extension, on se connecte, on enregistre une page et on range ses cartes par catégories sur le whiteboard. Les résumés et les cours (lot 3) sont en cours. Objectif : une extension Chrome/Firefox qui enregistre des liens sur un whiteboard de veille, avec résumés et cours générés par IA, adossée à une API Node/TypeScript et à PostgreSQL.

Le projet a été redémarré le 15 décembre : la base du 14 décembre n'existe plus. Elle est recréée par la tâche [A-00](tasks/A-00-base-de-donnees.md) (fusionnée) : PostgreSQL démarre avec Docker Compose, crée le rôle `veille_api` et les 8 tables du [schéma relationnel](schema.md). Le lot 0 est bouclé ([lot-0-cadrage.md](tasks/lot-0-cadrage.md)) : décisions D-01 à D-06 retenues, specs dans [specs/](specs/), contrat d'API dans [api.md](api.md). Clés LLM (E-03) : voir les points ouverts ci-dessous.

Références : [consigne](../Consignes.md), [règles de travail](../AGENTS.md), [backlog](BACKLOG.md), tâches dans [docs/tasks/](tasks/), README à écrire (E-04).

## Reprise

- **Fonctionnement** : le backlog liste tout ce qui reste à faire ; une tâche prise devient un fichier `docs/tasks/<ID>-<slug>.md` (modèle [000-modele.md](tasks/000-modele.md)) et une branche du même nom. L'agent ne modifie que le fichier de sa tâche. Ce fichier-ci est mis à jour par le binôme en fin de tâche.

- **Échéances** : développement du lundi 14 au jeudi 17 décembre 2026 midi, oral le jeudi 17 décembre de 15 h à 17 h. Des événements aléatoires peuvent modifier les priorités.

- **Stack** : extension WebExtensions (Manifest V3) pour Chrome et Firefox, API Node/TypeScript, PostgreSQL sous Docker Compose. Outils précis de l'API et de l'extension : décisions D-01 et D-02 du backlog.

- **LLM** (ordre revu le 15 décembre après essais, client développé en A-05) : trois fournisseurs gratuits en relais, au format d'API d'OpenAI. LLM 1 : `gemini-3.1-flash-lite` ; LLM 2 : `nvidia/nemotron-3.5-super-vl:free` chez OpenRouter, qui remplace Mistral ; LLM 3 : `openai/gpt-oss-120b` chez Groq, avec deux fois moins de contenu à cause de sa limite gratuite. Chacun met `GEMINI_MODEL=gemini-3.1-flash-lite` dans son `.env`. Un utilisateur pourra brancher son compte payant avec sa clé API, chiffrée en base et jamais renvoyée au navigateur (A-07). Mesures et détails : [docs/config/llm.md](config/llm.md). `node scripts/test-llm-keys.mjs` vérifie les clés du `.env`.

- **LLM, points ouverts (E-03)** : les trois fournisseurs répondent le 15 décembre, mais chacun peut être saturé par moments (OpenRouter : 50 demandes par jour). Chacun crée sa clé OpenRouter et met à jour son `.env` et sa base : voir [E-03](tasks/E-03-openrouter.md).

- **Base de données** : `cp .env.example .env` (remplacer les « change-me »), puis `docker compose up -d`. Recette SQL : `bash scripts/recette/recette-bdd.sh`. Les scripts de `db/init/` ne s'exécutent qu'à l'initialisation d'un volume vide ; après une modification, recréer le volume avec `docker compose down -v` (efface les données). `.gitattributes` force LF sur les `.sh` et `.sql`, sinon ils échouent dans le conteneur.

- **Schéma** : D-04 (`cards.content`) et D-05 (`kind = 'post'`) sont intégrés dans le schéma. Supprimer une carte garde les générations qui la citent (décision du 15 décembre).

- **Contrôle du 15 décembre 2026 (PostgreSQL 17, environnement Linux de l'agent)** : recette A-00 passée (contraintes, droits de `veille_api`, transaction annulée, persistance). Détails et preuves dans [A-00](tasks/A-00-base-de-donnees.md).

- **Lot 1 (socle), code fusionné dans `main` le 15 décembre** :
  - API : configuration validée au démarrage, `GET /health`, erreurs et journaux sans donnée privée, inscription, connexion et routes protégées par JWT. Lancement et tests : [A-01](tasks/A-01-squelette-api.md).
  - Extension : manifest unique pour Chrome et Firefox, module d'appel à l'API, formulaires de connexion et d'inscription, extraction du contenu des pages. Lancement et tests : [B-01](tasks/B-01-squelette-extension.md).
  - Le `.env` doit contenir un `JWT_SECRET` d'au moins 32 caractères, sinon l'API refuse de démarrer.

- **Contrôle du lot 1, 15 décembre 2026 (macOS, Node 26, PostgreSQL 17)** : les suites de tests de l'API et de l'extension passent. L'API, restée lancée pendant que le conteneur PostgreSQL était supprimé puis recréé, répond de nouveau sans redémarrage.

- **Lot 1, reste à contrôler à la main** : charger l'extension dans Firefox et dans Chrome (B-01), refaire le parcours de connexion contre la vraie API (B-02), essayer l'extraction sur de vraies pages une fois B-04 faite (B-03), relire chacun les tâches de l'autre piste.

- **Lot 2 (enregistrer et retrouver ses liens), code fusionné dans `main` le 15 décembre** :
  - API : cartes (URL normalisée, domaines bloqués, doublons) et catégories. Corps de requête limité à 512 Ko.
  - Extension : popup « Enregistrer », whiteboard avec affichage, déplacement et catégories.

- **Contrôle du lot 2, 15 décembre 2026 (macOS, Node 26, PostgreSQL 17)** : 177 tests de l'API et 120 tests de l'extension passent, avec A-05 incluse.

- **Lot 2, reste à contrôler à la main** : enregistrer de vraies pages depuis Chrome et Firefox (B-04), vérifier l'affichage et le glisser-déposer dans Firefox (B-05 à B-07), relire chacun les tâches de l'autre piste.

- **Imprévus** : noter ici chaque événement aléatoire annoncé et la réponse choisie (E-07).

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

- [ ] [A-05](tasks/A-05-client-llm.md) · Client LLM avec relais (code prêt, à relire et à fusionner)

Prochaines tâches : A-06 (génération en transaction), puis B-08 et B-09.

## TODO

<!-- Actions communes qui ne relèvent d'aucune tâche du backlog. -->

- [ ] Se mettre d'accord sur le fonctionnement backlog + fichiers de tâches et sur la règle de mise à jour de ce fichier.

- [x] Choisir qui prend la piste A et la piste B, et le noter dans le tableau ci-dessus et dans le backlog.

- [x] Créer les dépôts local et distant, et pousser le cadrage (AGENTS.md, Consignes.md, docs/).

## VALIDATIONS

<!-- Contrôles exigés par la consigne, avec la tâche du backlog qui les porte. Cocher quand la preuve est dans le fichier de la tâche. -->

- [x] Compte PostgreSQL de l'API : opération autorisée acceptée, `DROP TABLE` refusé (contrôle du 15 décembre, rejouable avec `scripts/recette/recette-bdd.sh`).

- [ ] Contraintes SQL : chaque règle enfreinte directement en SQL est refusée par PostgreSQL, avec la contrainte en cause identifiée (R-01).

- [ ] Persistance : données enregistrées depuis l'extension, conteneur PostgreSQL supprimé puis recréé, données retrouvées dans l'extension (R-05).

- [ ] Sécurité de l'API : appel hors extension avec une donnée invalide ou une ressource d'un autre utilisateur, refus (400 ou 404) et base inchangée (R-02).

- [ ] Transaction : une erreur provoquée après la première écriture d'une génération ne laisse aucune modification en base (A-06).

- [ ] Ordre des sources : les tests vérifient la position de chaque source et section, pas seulement leur nombre (A-06).

- [ ] Relais LLM : le LLM 1 échoue, le LLM 2 produit la génération et `generations` l'indique ; si tous échouent, 503 et base inchangée (A-05, A-06).

- [ ] Clé API d'un utilisateur : chiffrée en base, renvoyée par aucune route, absente des journaux, utilisée en premier pour ses générations (A-07).

- [ ] Démonstration : quelques résumés et cours déjà en base, en cas de quota épuisé ou de panne des fournisseurs (R-03).

- [ ] Multi-navigateurs : l'extension s'installe et fonctionne sous Chrome et sous Firefox (R-04).

- [ ] Un autre groupe lance le projet en suivant uniquement le README (E-04).

## BUGS

<!-- Bugs qui ne relèvent d'aucune tâche en cours : problème observé, résultat attendu, contrôle à effectuer. Les autres vont dans le fichier de leur tâche. -->

Aucun bug connu.
