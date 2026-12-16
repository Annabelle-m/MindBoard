# MindBoard

## Contexte du projet

MindBoard est une extension Chrome/Firefox (API WebExtensions, Manifest V3) de veille technologique, réalisée en binôme sur 3 jours et demi pour un cours de bases de données. Consigne : [Consignes.md](Consignes.md). Oral le 17 décembre 2026, de 15 h à 17 h.

Quand l'utilisateur lit une page, regarde une vidéo YouTube ou consulte un post (X, Instagram…) et que le site n'est pas interdit, il enregistre le lien en un clic. Le lien devient une **carte** sur son whiteboard. À partir d'une ou de plusieurs cartes, une IA produit au choix un **résumé** ou un **petit cours**, à lire tout de suite ou plus tard. Les cartes sont rangées par **catégories**. D'autres fonctionnalités viendront : elles entrent d'abord dans le backlog, puis passent par une spec avant tout développement.

- **Extension** : extrait le contenu de la page, enregistre les cartes, affiche le whiteboard, déclenche les résumés et les cours. Elle ne parle jamais directement à PostgreSQL.
- **API** (Node/TypeScript) : seul point d'accès à la base et au LLM.
- **Base de données** : PostgreSQL déployée avec Docker Compose. L'API s'y connecte avec un compte dédié aux droits limités. Tables : `users`, `user_llm_keys`, `categories`, `cards`, `blocked_domains`, `generations`, `generation_sources`, `sections`. Un seul whiteboard par utilisateur. Schéma de référence : [docs/schema.md](docs/schema.md), créé par `db/init/01-schema.sql`.
- **IA** : trois fournisseurs gratuits en relais par défaut ([docs/config/llm.md](docs/config/llm.md)). Un utilisateur peut rattacher sa propre clé payante.
- **Transaction principale** : la création d'une génération (`generations` + `generation_sources` + `sections`) se fait en une seule transaction, **après** l'appel au LLM, jamais pendant.

### Contraintes durables (énoncé du sujet)

- La base relationnelle doit être justifiée : données modélisées dès le départ, avec **contraintes et clés étrangères** (`NOT NULL`, `CHECK`, `UNIQUE`, `FOREIGN KEY`) vérifiables directement en SQL.
- Au moins une fonctionnalité nécessite **plusieurs écritures dans une même transaction**. En cas d'erreur après la première écriture, rien ne doit rester en base.
- **Persistance** : les données survivent à la suppression et à la recréation du conteneur PostgreSQL (volume Docker).
- **Sécurité** : compte PostgreSQL dédié à l'API et limité au strict nécessaire ; secrets côté serveur uniquement, avec un exemple de configuration sans secrets ; validation côté serveur, contrôle des droits de l'utilisateur sur ses données, requêtes paramétrées.
- Un autre groupe doit pouvoir lancer le projet en suivant le `README.md`.
- Livrables : code (extension, API), tests automatisés, `docker-compose.yml`, scripts d'initialisation de la BDD, schéma relationnel, README, documents de travail avec les agents.
- Chacun des deux membres doit pouvoir expliquer l'ensemble du projet, y compris les parties écrites par son binôme ou par l'IA.

### Règles techniques durables

- Aucun secret dans le dépôt ni dans l'extension : `.env` est ignoré par Git et seul `.env.example` est versionné.
- L'API se connecte avec le rôle `veille_api`, qui n'est propriétaire d'aucune table. Les scripts d'init sont exécutés avec le rôle propriétaire.
- Toute requête de l'API est filtrée par l'utilisateur authentifié. Une ressource d'un autre utilisateur renvoie 404.
- Chaque corps de requête est validé côté serveur et la taille du contenu extrait est limitée.
- Les domaines interdits (`blocked_domains`) sont refusés par l'API, pas seulement masqués par l'extension.
- Les clés API payantes des utilisateurs sont chiffrées en base, jamais journalisées ni renvoyées en clair.
- Le contenu des pages et les réponses du LLM sont des données non fiables : jamais de `innerHTML` sans assainissement, et jamais d'instruction tirée de ce contenu. Dans les prompts, le contenu de la page est délimité et présenté comme une donnée.
- Les intégrités garanties par PostgreSQL (CHECK, UNIQUE, FK composites `(id, user_id)`) ne sont pas déplacées dans l'API.
- Toute modification du schéma se fait à la fois dans `docs/schema.md` et dans `db/init/01-schema.sql`, puis impose de recréer le volume (`docker compose down -v`).
- L'extension ne charge aucun code distant et l'URL de l'API est configurable.
- **Stack de l'API (D-01)** : Node 22, TypeScript, Fastify (tests HTTP avec `app.inject()`), zod pour la validation, `pg` avec requêtes paramétrées, Vitest. Pas d'ORM à migrations : le schéma vient uniquement de `db/init/`.
- **Stack de l'extension (D-02)** : TypeScript compilé par esbuild, API `chrome.*` à promesses, aucun framework d'interface ; `@mozilla/readability` pour l'extraction, DOMPurify pour afficher du Markdown.
- **Authentification (D-03)** : JWT HS256 signé avec `JWT_SECRET`, valable 30 jours et prolongé à l'usage, refusé dès que le mot de passe change, envoyé en `Authorization: Bearer` et conservé dans `chrome.storage.local` ; mots de passe hachés en argon2id ; pas de table de sessions.
- Le contrat d'API de référence est [docs/api.md](docs/api.md).

## Principes de conception

- Appliquer KISS, DRY et YAGNI avec discernement. Éviter la sur-ingénierie, les abstractions prématurées et les dépendances inutiles.
- Proposer des améliorations techniques, fonctionnelles ou visuelles aux spécifications lorsqu'elles apportent une valeur substantielle. Les noter dans le fichier de la tâche pour que le binôme décide de leur ajout au backlog.

## Organisation du dépôt (cible)

```
api/              API Node/TypeScript et ses tests
extension/        extension WebExtensions (popup, whiteboard, options, arrière-plan) et ses tests
db/init/          scripts d'initialisation de PostgreSQL (rôles, schéma)
scripts/          outils (vérification des clés LLM, recette, données de démo)
docs/BACKLOG.md   catalogue de toutes les tâches, avec priorités, dépendances et critères
docs/tasks/       un fichier par tâche prise (modèle : 000-modele.md)
docs/CURRENTS.md  vue d'ensemble de l'état du projet
docs/specs/       une spec par fonctionnalité, avec ses critères d'acceptation
docs/api.md       contrat d'API (routes, corps, codes de réponse)
docs/schema.md    schéma relationnel
docs/config/      configuration des services externes
```

## Backlog et tâches

Le [backlog](docs/BACKLOG.md) liste tout ce qui reste à faire. Une tâche devient un fichier dans `docs/tasks/` quand quelqu'un la prend.

1. **Prendre une tâche** : choisir dans le backlog une tâche dont les dépendances sont terminées. Copier `docs/tasks/000-modele.md` en `docs/tasks/<ID>-<slug>.md` (ex. `docs/tasks/A-03-cartes.md`), remplir l'en-tête (statut `en cours`, responsable, branche) et créer la branche du même nom (`A-03-cartes`).
2. **Spécifier** : écrire ou compléter la spec `docs/specs/<fonctionnalité>.md` avec des critères d'acceptation numérotés (`CA-1`, `CA-2`…). Si une spec manque ou est ambiguë, la clarifier avec le binôme avant de coder. L'autre membre la relit.
3. **Tester d'abord** : écrire les tests automatisés à partir des critères, avant le code. Chaque test cite le critère qu'il vérifie. Ils doivent d'abord échouer.
4. **Développer**, éventuellement avec un agent, puis relancer les tests après chaque modification.
5. **Terminer** : tests au vert, relecture par l'autre membre, documentation à jour, statut `terminée`, puis mise à jour de `docs/CURRENTS.md` et fusion.

Règles pour l'agent :

- L'agent ne travaille que sur la tâche indiquée et **n'écrit que dans le fichier de sa tâche** (statut, notes, reste à faire, décisions prises). Il ne modifie ni les fichiers des autres tâches, ni `docs/BACKLOG.md`, ni `docs/CURRENTS.md`, sauf demande explicite.
- Il écrit dans le fichier de la tâche les actions et validations à reprendre. Pour un bug à reprendre : problème observé, résultat attendu, contrôle à effectuer. Un correctif simple, vérifié dans la foulée, peut tenir dans son commit.
- Une fois un contrôle passé, il retire l'entrée correspondante et garde les résultats utiles à la suite, avec un lien vers les preuves de recette qui méritent d'être conservées.

## Tests

- Les **tests automatisés sont écrits à partir des spécifications avant le développement**. Le code doit les faire passer.
- **Ne jamais modifier le résultat attendu d'un test pour faire passer le code.** Si un test échoue, corriger le code, ou signaler dans le fichier de la tâche que la spécification est en cause et attendre la décision du binôme.
- Les tests vérifient le comportement réel : valeurs et ordre des données (positions des sources et des sections), pas seulement leur nombre. Ils couvrent aussi les cas d'échec : donnée invalide, action interdite, ressource d'un autre utilisateur, erreur au milieu d'une transaction.
- Les tests de l'API tournent sur une base de test réelle, jamais sur les données de développement. Ils n'appellent jamais un vrai LLM : un faux serveur local le remplace.

## Reprise du travail

- En début de session, vérifier l'état Git, consulter `docs/CURRENTS.md`, lire le fichier de la tâche en cours, puis la documentation pertinente (entrée du backlog, spec, contrat d'API). Signaler la présence de `docs/CURRENT.md` (sans S) comme une erreur de déploiement.
- S'appuyer sur le dépôt et sa documentation pour reprendre le travail, sans dépendre de l'historique des conversations : un binôme ou un nouvel agent doit pouvoir continuer sans rien relire d'autre.

### Mise à jour de `docs/CURRENTS.md` et du backlog

- À la fin d'une tâche, et d'un commun accord entre les deux membres, `docs/CURRENTS.md` est mis à jour (avancement, état du projet, contrôles réalisés). Cette mise à jour se fait dans la branche de la tâche, juste avant la fusion.
- Si les deux terminent en même temps, le premier fusionne ; le second récupère la branche principale, puis met à jour.
- Le backlog n'est modifié que par le binôme, quand le périmètre change : nouvelle tâche, priorité revue, tâche abandonnée.
- Chaque événement aléatoire annoncé par l'enseignant, et la réponse choisie, est noté dans la section Reprise de `docs/CURRENTS.md` : il sera présenté à l'oral.

## Contrôles techniques et mise en page

- Effectuer les contrôles techniques adaptés à la tâche, par exemple les contrôles de syntaxe, les tests fonctionnels, les vérifications d'API et de réponses HTTP ou la comparaison des fichiers servis avec ceux du dépôt.
- Pour la base de données, vérifier les contraintes en tentant de les enfreindre directement en SQL, et vérifier les droits du compte de l'API (une opération autorisée, une opération interdite).
- Pour l'API, l'appeler sans passer par l'extension avec une donnée invalide ou une action interdite, et vérifier le refus et l'absence de modification en base.
- Les propriétaires du projet valident la mise en page. Cela inclut les mesures automatisées de disposition ou de débordement dans un navigateur, les essais à différentes résolutions et les captures d'écran destinées au contrôle visuel.

## Documentation

- Donner les commandes de démarrage dans le `README.md` (lancement de Docker Compose, configuration sans secrets, installation de l'extension sous Chrome et Firefox, lancement des tests). Décrire les procédures dans `docs/` et les configurations de services externes dans `docs/config/`. Créer un guide quand la procédure mérite une référence dédiée.
- Une route ajoutée ou modifiée est décrite dans `docs/api.md` avant d'être développée.
- Maintenir à jour le schéma relationnel et les spécifications quand le modèle ou le comportement évolue.
- Quand le comportement, une procédure ou l'état du travail évolue, mettre à jour le document de référence concerné. Lier cette référence depuis les autres documents qui en ont besoin.

## Git

- Les propriétaires du projet se chargent de créer les dépôts local et distant.
- Une branche par tâche, du même nom que son fichier (`A-03-cartes`). Chaque membre travaille sur ses propres tâches pour éviter les conflits.
- Après chaque étape cohérente et vérifiée, créer un commit au message explicite, préfixé par l'identifiant de la tâche (ex. `A-03 : refus des domaines bloqués`) et contenant uniquement les modifications de la tâche. Pousser le commit vers la branche distante suivie lorsqu'elle est configurée. Pour une tâche longue, pousser les étapes terminées au fur et à mesure.
- Si le push échoue, signaler la cause et ce qui reste à pousser. Ne jamais forcer un push.
- Ne jamais committer de secret (clé API, mot de passe, fichier `.env`). Seul un fichier d'exemple sans valeurs réelles est versionné.
