# Backlog MindBoard

> Catalogue de tout ce qui est à faire, classé par lot et par priorité, sans dates. Ce fichier ne porte aucun statut : le statut d'une tâche vit dans son fichier `docs/tasks/`, et la vue d'ensemble dans [CURRENTS.md](CURRENTS.md). Seul le binôme modifie ce fichier, quand le périmètre change.

## Mode d'emploi

- **Identifiants** : `D-` décision commune, `E-` tâche commune, `A-` piste API et base, `B-` piste extension, `R-` recette de la consigne, `I-` idée pour plus tard. Un identifiant n'est jamais réutilisé.
- **Priorité** : **M** indispensable (consigne ou démonstration), **S** prévu mais sacrifiable en cas d'imprévu, **C** bonus si du temps reste.
- **Prendre une tâche** : vérifier que ses dépendances sont terminées, copier [tasks/000-modele.md](tasks/000-modele.md) en `tasks/<ID>-<slug>.md` (ex. `tasks/A-03-cartes.md`), remplir l'en-tête et créer la branche du même nom. La procédure complète est dans [AGENTS.md](../AGENTS.md).
- **Terminée** quand : les critères d'acceptation sont couverts par des tests qui passent, l'autre membre a relu, la documentation est à jour, le fichier de la tâche passe en `terminée` et CURRENTS.md est mis à jour avant la fusion.
- **Nouvelle idée ou tâche imprévue** : le binôme l'ajoute ici avec un nouvel identifiant, une priorité et ses critères, avant de créer son fichier.

## Répartition

Deux pistes parallèles, reliées par le contrat d'API (E-02).

| Piste | Périmètre | Responsable |
| --- | --- | --- |
| **A — API et base** | Node/TypeScript, PostgreSQL, LLM, sécurité, tests d'intégration | Annabelle |
| **B — Extension** | Manifest V3, extraction de contenu, popup, whiteboard, options, Chrome et Firefox | Tom |

- Chaque membre relit les tâches de l'autre piste : c'est ce qui permet à chacun de tout expliquer à l'oral.
- Tant qu'une route n'est pas prête, la piste B travaille avec des réponses factices conformes au contrat d'API.
- Les tâches `E-` et `D-` se font à deux ; la colonne « Pilote » indique qui tient la plume.

## Jalons

1. **Socle** : décisions prises, contrat d'API écrit, l'API et l'extension démarrent (lot 0 et lot 1).
2. **MVP démontrable** : depuis une page, on se connecte, on enregistre le lien et la carte apparaît sur le whiteboard (lot 2).
3. **Cœur** : un résumé ou un cours est généré, la transaction et le relais LLM sont testés (lot 3).
4. **Consigne couverte** : tous les contrôles `R-` passent et un autre groupe peut lancer le projet avec le README (lot 5).
5. Les tâches **S** et **C** restantes ne passent qu'après le jalon 4, sauf si elles ne retardent rien.

Les tâches du lot 0 sont courtes et se font à deux : un seul fichier de tâche, `tasks/lot-0-cadrage.md`, peut les regrouper.

Chemin critique : A-00 et D-01 à D-06 → E-02 → A-01 → A-02 → A-03 → A-05 → A-06 → R-01 à R-05.

## Lot 0 — Décisions et contrats (à deux)

### D-01 · Stack de l'API (M)

- Proposition : Fastify (avec `inject()` pour les tests HTTP), zod pour la validation, `pg` avec requêtes paramétrées, Vitest.
- Pas d'ORM à migrations : le schéma vient de `db/init/` et `veille_api` ne peut ni créer ni modifier de table.
- Consigner la décision dans AGENTS.md.

### D-02 · Stack de l'extension (M)

- Proposition : TypeScript compilé par esbuild, API `chrome.*` à promesses (comprise par Chrome et Firefox), aucun framework d'interface.
- Dépendances utiles : `@mozilla/readability` pour extraire le texte d'un article, DOMPurify si on affiche du Markdown.

### D-03 · Authentification (M)

- Proposition : jeton JWT signé par l'API (secret dans `.env`), durée de vie limitée, envoyé en `Authorization: Bearer`, conservé dans `chrome.storage.local`.
- Pas de table de sessions : la déconnexion supprime le jeton côté extension. Limite à assumer à l'oral : un jeton volé reste valable jusqu'à son expiration.

### D-04 · Conserver le contenu extrait (M, bloque A-03 et A-06)

- Problème : le schéma ne garde pas le contenu des pages. Or le whiteboard doit générer plus tard à partir de plusieurs cartes, et l'API ne peut pas relire un post X, Instagram ou une page derrière une connexion.
- Proposition : colonne `cards.content text NOT NULL` avec `CHECK (char_length(content) BETWEEN 1 AND 100000)`, remplie à l'enregistrement.
- Alternative écartée : générer seulement depuis la page ouverte, ce qui supprime la génération multi-cartes.
- Modifier `docs/schema.md` et `db/init/01-schema.sql` ensemble, puis recréer le volume.

### D-05 · Type des posts de réseaux sociaux (M)

- `cards.kind` n'accepte que `article`, `documentation` et `video`. Ajouter `post` au CHECK, même procédure que D-04.
- Le type est détecté par l'extension et corrigeable par l'utilisateur.
- Lister dans la spec `extraction.md` les sites et types de contenu pris en charge (pages web, documentation, YouTube, X, Instagram), et choisir la liste initiale de `blocked_domains` : les sites dont les conditions interdisent la réutilisation de leur contenu.

### D-06 · Format de sortie du LLM (M)

- JSON attendu : `{ "title": "…", "sections": [{ "title": "…", "content": "…" }] }`, contenu en Markdown.
- Résumé : quelques sections courtes. Cours : objectifs, notions, exemples, points à retenir.
- Une réponse non conforme compte comme un échec du fournisseur (passage au suivant).
- Documenter dans la spec `generation.md` et dans [docs/config/llm.md](config/llm.md).

### E-01 · Specs des fonctionnalités (M, après les décisions)

- Une spec par fonctionnalité dans `docs/specs/`, avec ses critères d'acceptation numérotés. Le pilote l'écrit, l'autre la relit.

| Spec | Couvre | Pilote |
| --- | --- | --- |
| `auth.md` | inscription, connexion, jeton, déconnexion | A |
| `cartes.md` | enregistrement, domaines bloqués, doublons, déplacement, suppression | A |
| `categories.md` | création, couleur, rangement, suppression | A |
| `generation.md` | résumé, cours, relais LLM, transaction, consultation | A |
| `cle-api.md` | clé LLM de l'utilisateur | A |
| `extraction.md` | contenu extrait par type de page, limites | B |
| `popup.md` | enregistrer, résumer, cours depuis la page courante | B |
| `whiteboard.md` | affichage, déplacement, catégories, génération multi-cartes | B |

### E-02 · Contrat d'API (M, pilote A, après D-01 à D-06)

- `docs/api.md` : routes, corps, réponses et codes. Proposition de codes : 400 donnée invalide, 401 non connecté, 404 absente ou appartenant à un autre utilisateur, 409 doublon, 413 contenu trop long, 422 domaine bloqué, 503 aucun LLM disponible.
- Routes proposées : `POST /auth/register`, `POST /auth/login`, `GET /me` ; `GET|POST /cards`, `PATCH|DELETE /cards/:id` ; `GET|POST /categories`, `PATCH|DELETE /categories/:id` ; `POST /generations`, `GET /generations?card_id=`, `GET|DELETE /generations/:id` ; `GET|PUT|DELETE /me/llm-key`.

### E-03 · Clés LLM et essai des fournisseurs (M, pilote A)

- Chacun crée ses clés gratuites Gemini, OpenRouter et Groq dans son `.env` et les vérifie avec `node scripts/test-llm-keys.mjs`.
- Le pilote compare les trois sur un long article (résumé puis cours) : qualité, temps de réponse, respect du JSON de D-06, nom exact du modèle Gemini. Résultats dans docs/config/llm.md.

## Lot 1 — Socle

### A-00 · Base de données (M, ajoutée le 15 décembre)

- Le projet repart de zéro : recréer PostgreSQL sous Docker Compose (volume nommé), le rôle `veille_api` aux droits limités table par table, les 8 tables de [schema.md](schema.md) avec D-04 et D-05 intégrés, une base de test séparée.
- Critères : chaque contrainte enfreinte en SQL direct est refusée avec son nom ; `veille_api` insère mais ne peut ni `DROP`, ni `ALTER`, ni `CREATE` ; une erreur à la 4ᵉ écriture d'une génération ne laisse aucune ligne ; les données survivent à `docker compose down` puis `up`. Recette rejouable dans `scripts/recette/` (base de R-01).

### A-01 · Squelette de l'API (M, dépend de D-01)

- Configuration lue dans `.env` et validée au démarrage (arrêt immédiat si une variable manque).
- Connexion avec `veille_api` ; `GET /health` vérifie la base.
- Erreurs au format unique `{ "error": { "code", "message" } }`, sans détail SQL renvoyé au client.
- Limite de taille des corps de requête ; journaux sans secrets ni contenu de page.
- Harnais de tests : base de test séparée, vidée par le rôle propriétaire avant chaque fichier de tests, API testée avec `veille_api`. Une seule commande `npm test`.

### A-02 · Authentification (M, dépend de A-01, D-03)

- Inscription : prénom, nom, email, mot de passe (longueur minimale), hachage argon2id ou bcrypt.
- Critères : email déjà utilisé avec une autre casse → 409 (`users_email_key`) ; email inconnu et mauvais mot de passe → même 401 (pas d'indice sur l'existence du compte) ; route protégée sans jeton ou avec jeton expiré → 401 ; `password_hash` n'est jamais renvoyé.

### B-01 · Squelette de l'extension (M, dépend de D-02)

- Un seul manifest pour Chrome et Firefox : `background.service_worker` et `background.scripts`, `browser_specific_settings.gecko.id`.
- Pages popup, whiteboard et options. Permissions minimales : `activeTab`, `scripting`, `storage`, `host_permissions` limitées à l'URL de l'API.
- Un module unique d'appel à l'API : URL de base configurable, jeton ajouté automatiquement, 401 → retour à l'écran de connexion.
- Critères : l'extension se charge sans erreur dans Chrome et dans Firefox ; aucun secret dans son code.

### B-02 · Connexion et inscription (M, dépend de B-01, A-02 ou réponses factices)

- Formulaires dans le popup quand aucun jeton n'est présent ; déconnexion.
- Messages clairs pour 400, 401 et 409.

### B-03 · Extraction du contenu (M, dépend de B-01, D-04, D-05)

- Fonction pure, testée sur des pages HTML enregistrées dans les tests (article, documentation, vidéo YouTube, post X) : titre, URL, type détecté, texte principal tronqué à la limite de D-04.
- Injectée à la demande avec `scripting.executeScript` (pas de script permanent sur toutes les pages).
- YouTube : titre et description ; la transcription est l'idée I-01.

## Lot 2 — Enregistrer et retrouver ses liens (MVP)

### A-03 · Cartes (M, dépend de A-02, D-04, D-05)

- Création, liste, modification (titre, type, position, catégorie) et suppression.
- L'URL est normalisée par l'API (fragment `#…` retiré) avant le contrôle des doublons.
- Critères : domaine bloqué ou sous-domaine (`fr.linkedin.com`) → 422, mais `notlinkedin.com` est accepté ; même URL deux fois → 409 ; contenu trop long → 413 ; carte d'un autre utilisateur → 404. Après chaque refus, la base est inchangée.

### A-04 · Catégories (M, dépend de A-02)

- Création, liste, modification et suppression.
- Critères : nom déjà pris par le même utilisateur → 409 ; couleur hors format `#rrggbb` → 400 ; supprimer une catégorie déclasse ses cartes sans les supprimer ; ranger une carte dans la catégorie d'un autre utilisateur → 404 (et refus de la FK composite en SQL).

### B-04 · Popup « Enregistrer » (M, dépend de B-02, B-03, A-03)

- Sur la page courante : extraire, envoyer, choisir éventuellement une catégorie.
- États gérés : enregistré, déjà enregistré (409, proposer d'ouvrir la carte), domaine bloqué, page non prise en charge (`chrome://`, `about:`, PDF), erreur réseau.

### B-05 · Whiteboard : affichage (M, dépend de B-02, A-03)

- Toutes les cartes à leur position : titre, domaine, type, couleur de catégorie. Ouvrir le lien, supprimer une carte, état vide.
- Tout texte venant d'une page est affiché avec `textContent`.

### B-06 · Whiteboard : déplacement (M, dépend de B-05)

- Glisser-déposer ; la nouvelle position est enregistrée au relâchement et retrouvée après rechargement.

### B-07 · Whiteboard : catégories (M, dépend de B-05, A-04)

- Créer, renommer, recolorer et supprimer une catégorie ; ranger une carte ; filtrer le whiteboard par catégorie.

## Lot 3 — Résumés et cours

### A-05 · Client LLM avec relais (M, dépend de A-01, D-06, E-03)

- Un seul client au format d'API d'OpenAI. Ordre : clé de l'utilisateur si elle existe (A-07), puis Gemini, OpenRouter et Groq (ordre revu le 15 décembre après essais, voir [config/llm.md](config/llm.md)). Budget de contenu propre à chaque fournisseur : 40 000 caractères, 20 000 pour Groq.
- Passage au fournisseur suivant sur toute erreur HTTP, panne réseau, délai dépassé ou JSON non conforme. Si tous échouent, erreur dédiée (→ 503).
- Le contenu des pages est délimité dans le prompt et présenté comme une donnée.
- Tests avec un faux serveur LLM local, jamais de vrai appel.

### A-06 · Génération en transaction (M, dépend de A-03, A-05)

- `POST /generations` avec `kind` et une liste ordonnée de cartes (1 à 10, taille totale limitée).
- Cartes vérifiées d'abord (404 si l'une n'appartient pas à l'utilisateur), appel au LLM **avant** `BEGIN`, puis une seule transaction : `generations`, `generation_sources` (position = ordre demandé), `sections` (position = ordre du LLM).
- Consultation : liste filtrable par carte, détail avec sources et sections triées ; suppression.
- Critères : chaque source et chaque section est à sa position (pas seulement leur nombre) ; `provider` et `model` indiquent le fournisseur réellement utilisé ; relais épuisé → 503 et base inchangée ; erreur provoquée après la première écriture (par exemple une section au titre vide, ou une carte d'un autre utilisateur passée directement à la fonction transactionnelle) → aucune ligne conservée.

### B-08 · Popup « Résumer » et « Cours » (M, dépend de B-04, A-06)

- Si la page n'est pas encore enregistrée, l'enregistrer d'abord.
- Indicateur d'attente et bouton désactivé pendant la génération (pas de double envoi). À la fin, ouvrir la génération.
- Message clair en cas de 503.

### B-09 · Vue d'une génération (M, dépend de A-06)

- Titre, sections dans l'ordre, sources cliquables, fournisseur et modèle.
- Rendu sûr : `textContent`, ou Markdown assaini par DOMPurify.
- Depuis une carte du whiteboard : liste de ses résumés et cours.

### B-10 · Whiteboard : génération multi-cartes (S, dépend de B-05, B-09)

- Sélectionner plusieurs cartes ; l'ordre de sélection devient l'ordre des sources ; choisir résumé ou cours.

## Lot 4 — Clé API de l'utilisateur

### A-07 · Clé LLM de l'utilisateur (S, dépend de A-05)

- Enregistrer ou remplacer (`PUT`), consulter (`GET` : `base_url`, `model`, `key_last4` seulement), supprimer.
- Chiffrement AES-256-GCM avec une clé maître dans `.env` et un IV aléatoire de 12 octets à chaque écriture.
- Critères : `base_url` en `https://` uniquement ; aucune route ni aucun journal ne contient la clé ; ses générations passent d'abord par son fournisseur.

### B-11 · Page d'options : clé LLM (S, dépend de B-01, A-07)

- Saisir l'URL, le modèle et la clé ; afficher `••••1234` ; remplacer ; supprimer.
- Le champ est vidé après l'envoi et la clé n'est jamais conservée dans l'extension.

### A-08 · Modifier et supprimer son compte (M, ajoutée le 15 décembre, dépend de A-02)

- `PATCH /me` (prénom, nom, email, mot de passe) et `DELETE /me` : le mot de passe actuel est exigé pour changer l'email ou le mot de passe, et pour supprimer le compte, qui efface toutes ses données.
- Droits de `veille_api` sur `users` élargis au strict nécessaire (`DELETE`, et `UPDATE` de 4 colonnes) : schéma, recette R-01 et spec auth à jour. Chaque base existante doit recevoir les deux `GRANT` (voir la tâche).
- Spec : [auth.md](specs/auth.md) CA-14 à CA-23. Débloque B-13.

## Lot 5 — Recette de la consigne et livrables

### R-01 · Recette de la base (M, piste A)

- Scripts rejouables dans `scripts/recette/` : avec `veille_api`, une opération autorisée réussit et `DROP TABLE` échoue ; chaque contrainte de [schema.md](schema.md) est violée en SQL direct et le nom de la contrainte en cause est affiché.

### R-02 · Sécurité de l'API sans l'extension (M, piste A)

- Requêtes `curl` documentées : sans jeton, donnée invalide, ressource d'un autre utilisateur, domaine bloqué. Chaque fois : refus attendu et nombre de lignes identique avant et après.

### R-03 · Données de démonstration (M, piste A)

- Script qui crée un compte de démo avec cartes, catégories et quelques résumés et cours déjà générés, pour présenter même sans accès aux LLM.

### R-04 · Multi-navigateurs (M, piste B)

- Parcours complet dans Chrome puis dans Firefox ; noter les différences rencontrées dans le README.

### R-05 · Persistance depuis l'extension (M, piste B)

- Enregistrer des données depuis l'extension, supprimer puis recréer le conteneur PostgreSQL, retrouver les données dans l'extension.

### E-04 · README (M, pilote B)

- Prérequis, `cp .env.example .env`, `docker compose up -d`, lancement de l'API, installation de l'extension dans Chrome (non empaquetée) et Firefox (`about:debugging`), lancement des tests, compte de démo.
- L'autre membre le teste depuis un clone propre, comme le ferait un autre groupe.

### E-05 · Schéma relationnel à jour (M, pilote A)

- [schema.md](schema.md) et `01-schema.sql` identiques après D-04 et D-05 ; diagramme et exemples de violations à jour.

### E-06 · Préparation de l'oral (M, à deux)

- Scénario de démonstration partant d'une action de l'utilisateur (enregistrer un article, puis en générer un cours) et traversant extension → API → transaction → base.
- Questions à savoir justifier tous les deux : pourquoi le LLM est appelé hors transaction, pourquoi des FK composites, pourquoi 404 plutôt que 403, limites du JWT, choix du relais LLM, méthode avec l'IA, réponses aux imprévus.
- Plan de secours : données de R-03 et captures si le réseau ou les fournisseurs font défaut.

### E-07 · Réserve pour imprévus (M, à deux)

- La consigne annonce des événements aléatoires. Les tâches **S** et **C** servent de variable d'ajustement. Chaque événement et la réponse choisie sont notés dans la section Reprise de CURRENTS.md.

### B-13 · Profil modifiable, navigation et mot de passe visible (M, ajoutée le 15 décembre, dépend de B-12, A-08)

- Navigation : Paramètres juste au-dessus du compte. Page Mon profil : modifier prénom, nom et email, changer son mot de passe, supprimer son compte. Bouton « œil » sur chaque mot de passe.
- Spec : [interface.md](specs/interface.md) CA-1 et CA-15 à CA-20.

### A-09 · Recommandations sur l'accueil (S, ajoutée le 16 décembre à la demande d'Annabelle, dépend de A-05, B-12, B-13)

- Paramètres : l'utilisateur renseigne ses centres d'intérêt, chacun avec un nom et une fréquence (chaque jour, semaine ou mois).
- Accueil : un encart propose des vidéos, articles, posts ou documentations sur ces sujets. Pour chacun : cours, résumé, garder pour plus tard ou supprimer.
- L'IA choisit parmi de vrais résultats de recherche et n'écrit jamais d'adresse : aucun lien inventé. Les liens déjà enregistrés, déjà proposés ou de domaines interdits sont écartés.
- Base : tables `preferences` et `recommendations` ; les nouvelles propositions et la date du sujet s'écrivent dans une seule transaction, après les appels à l'IA.
- Spec : [recommandations.md](specs/recommandations.md).

### A-10 · Mes Favoris : abonnements RSS, Atom et YouTube (M, ajoutée le 16 décembre à la demande de Tom, dépend de A-03, A-09, B-12)

- Popup : « S'abonner » sur une page qui annonce un flux RSS ou Atom, ou sur une page YouTube (flux public de la chaîne).
- Page Mes Favoris : derniers articles et vidéos de tous les abonnements, filtre par source, « Actualiser », désabonnement, ajout par adresse. Pour chacun : cours, résumé ou garder.
- L'API lit les flux (domaines interdits, adresses privées refusées). Rafraîchissement à l'ouverture de la page, au plus toutes les 30 minutes.
- Base : tables `subscriptions` et `feed_items` ; ajouts, date de lecture et purge d'un rafraîchissement dans une seule transaction.
- Spec : [favoris.md](specs/favoris.md).

### A-12 · Cours récemment consultés (S, ajoutée le 16 décembre à la demande d'Annabelle, dépend de A-06, B-09, B-12)

- Accueil : « Mes catégories » laisse place aux cours récemment consultés, avec une barre de progression. Les catégories restent dans la bibliothèque.
- La progression suit la lecture et ne recule jamais. Elle est en base : elle suit l'utilisateur d'un navigateur à l'autre.
- Spec : [cours.md](specs/cours.md) CA-1 à CA-5.

### A-13 · Exercices interactifs corrigés (S, ajoutée le 16 décembre à la demande d'Annabelle, dépend de A-06, B-09)

- Sous un cours : des exercices à choix, à réponse écrite et, quand le sujet s'y prête, de code. Le JavaScript et le SQL s'exécutent dans un bac à sable, dans le navigateur.
- Les choix sont corrigés par l'API sans IA ; l'IA corrige les réponses écrites et le code, avec une explication.
- Spec : [cours.md](specs/cours.md) CA-6 à CA-19.

## Lot 6 — Idées pour plus tard (C)

- **I-01** · Transcription des vidéos YouTube comme contenu de la carte, quand elle est disponible.
- **I-02** · Recherche dans ses cartes (titre et contenu) avec la recherche plein texte de PostgreSQL (`tsvector` et index GIN) : un bon sujet base de données pour l'oral.
- **I-03** · Menu contextuel et raccourci clavier « Enregistrer dans MindBoard ».
- **I-04** · Export d'un résumé ou d'un cours en Markdown.
- **I-05** · Quiz généré à partir d'un cours.
