# Schéma relationnel

> Référence du modèle de données. Le script qui le crée est [db/init/01-schema.sql](../db/init/01-schema.sql) : toute modification se fait dans les deux fichiers, puis impose de recréer le volume (`docker compose down -v`, qui efface les données), ou d'appliquer le script de mise à jour de `db/maj/` quand il existe. PostgreSQL 17 (15 au minimum).

## Vue d'ensemble

Chaque utilisateur possède ses catégories, ses cartes (un seul whiteboard par utilisateur) et ses générations. Une génération (résumé ou cours) est produite à partir d'une liste ordonnée de cartes, et se compose de sections ordonnées.

```mermaid
erDiagram
  users ||--o{ user_llm_keys : "enregistre"
  users ||--o{ categories : possède
  users ||--o{ cards : possède
  users ||--o{ generations : possède
  categories |o--o{ cards : range
  generations ||--|{ generation_sources : "s'appuie sur"
  cards ||--o{ generation_sources : "sert de source"
  generations ||--|{ sections : contient
  generations ||--o| course_progress : "lu jusqu'à"
  generations ||--o{ exercises : propose
  exercises ||--o{ exercise_options : "offre des choix"
  exercises ||--o{ exercise_attempts : reçoit
  users ||--o| generation_usage : "consomme"
  users ||--o{ preferences : renseigne
  preferences ||--o{ recommendations : "donne lieu à"
  users ||--o{ subscriptions : "s'abonne"
  subscriptions ||--o{ feed_items : publie
```

`blocked_domains` et `trusted_domains` sont des listes communes, sans lien avec les utilisateurs.

## Tables

### `users`

| Colonne | Type | Règles |
| --- | --- | --- |
| `id` | `bigint` identity | clé primaire |
| `first_name`, `last_name` | `text` | `NOT NULL`, 1 à 100 caractères hors espaces |
| `email` | `text` | `NOT NULL`, **unique** (`users_email_key`), en minuscules (`users_email_lowercase`), format `x@y.z` |
| `password_hash` | `text` | `NOT NULL`, non vide (hash argon2id, jamais renvoyé par l'API) |
| `language` | `text` | langue des résumés et des cours : `fr` (par défaut), `en`, `es`, `de` ou `it` |
| `recovery_code_hash` | `text` | non vide (`users_recovery_code_hash_nonempty`) ; hash argon2id du code de récupération ([mot de passe oublié](specs/auth.md#mot-de-passe-oublié)), jamais renvoyé. `NULL` : aucun code généré |
| `is_admin` | `boolean` | `NOT NULL`, `false` par défaut ; seul le rôle propriétaire l'écrit ([espace admin](specs/admin.md)) |
| `created_at` | `timestamptz` | `NOT NULL`, `now()` par défaut |

Supprimer un utilisateur supprime en cascade ses catégories, cartes, générations (avec leurs sources et sections) et sa clé LLM.

L'API met l'email en minuscules avant d'écrire : `Ana@x.fr` et `ana@x.fr` donnent le même compte, et la deuxième inscription est refusée par `users_email_key` (409).

### `generation_usage`

Résumés et cours demandés dans la journée (B-15). Une ligne par utilisateur, séparée de `generations` : supprimer un résumé ne redonne pas d'essai.

| Colonne | Type | Règles |
| --- | --- | --- |
| `user_id` | `bigint` | clé primaire, FK → `users`, suppression en cascade |
| `day` | `date` | jour compté, heure de Paris |
| `used` | `integer` | 0 ou plus (`generation_usage_used_positive`) |

### `user_llm_keys`

Clés LLM payantes d'un utilisateur, chiffrées par l'API en AES-256-GCM (A-07). **Une seule active au plus** par utilisateur, garanti par l'index unique partiel `user_llm_keys_one_active` (`UNIQUE (user_id) WHERE is_active`). Aucune active : service gratuit.

| Colonne | Type | Règles |
| --- | --- | --- |
| `id` | `bigint` identity | clé primaire |
| `user_id` | `bigint` | FK → `users`, suppression en cascade |
| `is_active` | `boolean` | clé utilisée en ce moment |
| `base_url` | `text` | `https://` uniquement (`user_llm_keys_base_url_https`) |
| `model` | `text` | 1 à 200 caractères |
| `key_ciphertext` | `bytea` | `NOT NULL` |
| `key_iv` | `bytea` | exactement 12 octets |
| `key_tag` | `bytea` | exactement 16 octets (tag d'authentification GCM) |
| `key_last4` | `text` | exactement 4 caractères (seule partie affichée) |
| `updated_at` | `timestamptz` | `now()` par défaut |

### `categories`

| Colonne | Type | Règles |
| --- | --- | --- |
| `id` | `bigint` identity | clé primaire |
| `user_id` | `bigint` | FK → `users`, cascade |
| `name` | `text` | 1 à 50 caractères, **unique par utilisateur** (`categories_user_name_key`) |
| `color` | `text` | format `#rrggbb` en minuscules (`categories_color_format`), `#6b7280` par défaut |

`UNIQUE (id, user_id)` sert de cible aux clés étrangères composites.

### `cards`

| Colonne | Type | Règles |
| --- | --- | --- |
| `id` | `bigint` identity | clé primaire |
| `user_id` | `bigint` | FK → `users`, cascade |
| `category_id` | `bigint` | facultatif ; FK composite `(category_id, user_id)` → `categories (id, user_id)` (`cards_category_fk`) |
| `url` | `text` | `http(s)://`, au plus 2 048 caractères, **sans fragment** `#` ; **unique par utilisateur** (`cards_user_url_key`) |
| `domain` | `text` | en minuscules |
| `title` | `text` | 1 à 300 caractères |
| `kind` | `text` | `article`, `documentation`, `video` ou `post` (`cards_kind_check`, D-05) |
| `content` | `text` | contenu extrait, 1 à 100 000 caractères (`cards_content_len`, D-04) |
| `pos_x`, `pos_y` | `integer` | position sur le whiteboard, 0 à 100 000 (`cards_position_check`) |
| `created_at` | `timestamptz` | `now()` par défaut |

- La FK composite empêche de ranger une carte dans la catégorie d'un autre utilisateur, même si l'API se trompe.
- Supprimer une catégorie **déclasse** ses cartes : `ON DELETE SET NULL (category_id)` remet seulement `category_id` à `NULL`, sans toucher `user_id`.

### `preferences`

Centres d'intérêt renseignés dans le profil (A-09).

| Colonne | Type | Règles |
| --- | --- | --- |
| `id` | `bigint` identity | clé primaire |
| `user_id` | `bigint` | FK → `users`, cascade |
| `name` | `text` | 1 à 80 caractères, **unique par utilisateur sans tenir compte des majuscules** (index unique `preferences_user_name_key` sur `lower(name)`) |
| `frequency` | `text` | `daily`, `weekly` ou `monthly` |
| `refreshed_at` | `timestamptz` | dernier renouvellement ; `NULL` : jamais |
| `created_at` | `timestamptz` | `now()` par défaut |

`UNIQUE (id, user_id)` sert de cible à la clé étrangère composite de `recommendations`.

### `recommendations`

Vrais liens trouvés pour un centre d'intérêt et choisis par l'IA (A-09). Créés dans la même transaction que la mise à jour de `preferences.refreshed_at`.

| Colonne | Type | Règles |
| --- | --- | --- |
| `id` | `bigint` identity | clé primaire |
| `user_id`, `preference_id` | `bigint` | FK composite → `preferences (id, user_id)`, cascade : même utilisateur garanti |
| `url` | `text` | `http(s)`, 2048 caractères au plus, **unique par utilisateur** : jamais proposé deux fois |
| `title`, `reason` | `text` | 1 à 300 caractères |
| `kind` | `text` | `article`, `documentation`, `video` ou `post` |
| `status` | `text` | `pending` (par défaut), `accepted`, `dismissed` ou `expired` |
| `created_at` | `timestamptz` | `now()` par défaut |

### `trusted_domains`

Sites vérifiés, les seuls d'où peut venir une recommandation (A-09). Liste commune, sans lien avec les utilisateurs, gérée par le propriétaire en SQL. Un domaine couvre ses sous-domaines.

| Colonne | Type | Règles |
| --- | --- | --- |
| `domain` | `text` | clé primaire, en minuscules, format `exemple.fr` |
| `owner` | `text` | 1 à 100 caractères : qui répond du contenu du site |

### `course_progress`

Progression de lecture d'un cours (A-12), une ligne par cours consulté.

| Colonne | Type | Règles |
| --- | --- | --- |
| `generation_id` | `bigint` | clé primaire ; avec `user_id`, FK composite → `generations (id, user_id)`, cascade |
| `user_id` | `bigint` | `NOT NULL` |
| `progress` | `smallint` | part **lue**, 0 à 100 ; l'API ne l'écrit qu'en hausse. La progression affichée y ajoute les exercices, comptés à la lecture depuis `exercise_attempts` |
| `viewed_at` | `timestamptz` | dernière consultation |

### `exercises`

Exercices d'un cours (A-13), créés avec leurs choix dans une seule transaction.

| Colonne | Type | Règles |
| --- | --- | --- |
| `id` | `bigint` identity | clé primaire |
| `generation_id`, `user_id` | `bigint` | FK composite → `generations (id, user_id)`, cascade |
| `position` | `smallint` | 0 à 9, unique par cours |
| `kind` | `text` | `choice`, `text` ou `code` |
| `question`, `solution` | `text` | 1 à 5 000 et 1 à 10 000 caractères |
| `language` | `text` | obligatoire pour `code`, interdit sinon (`exercises_language_check`) |
| `starter`, `setup` | `text` | facultatifs, pour `code` seulement (`exercises_code_only`) |

### `exercise_options`

| Colonne | Type | Règles |
| --- | --- | --- |
| `exercise_id`, `position` | `bigint`, `smallint` | clé primaire ; FK → `exercises`, cascade ; position 0 à 7 |
| `content` | `text` | 1 à 1 000 caractères |
| `is_correct` | `boolean` | jamais envoyé avant une réponse |

### `exercise_attempts`

| Colonne | Type | Règles |
| --- | --- | --- |
| `id` | `bigint` identity | clé primaire |
| `exercise_id`, `user_id` | `bigint` | FK composite → `exercises (id, user_id)`, cascade |
| `answer` | `text` | 1 à 10 000 caractères ; positions cochées (`0,2`) pour un exercice à choix |
| `verdict` | `text` | `correct`, `partial` ou `incorrect` |
| `feedback` | `text` | 1 à 5 000 caractères |
| `created_at` | `timestamptz` | `now()` par défaut |

### `subscriptions`

Abonnements de la page Mes Favoris (A-10) : un flux RSS ou Atom, ou celui d'une chaîne YouTube.

| Colonne | Type | Règles |
| --- | --- | --- |
| `id` | `bigint` identity | clé primaire |
| `user_id` | `bigint` | FK → `users`, cascade |
| `feed_url` | `text` | adresse du flux, `http(s)`, 2 048 caractères au plus ; **unique par utilisateur** (`subscriptions_user_feed_key`) |
| `site_url` | `text` | facultatif ; page du site ou de la chaîne, `http(s)` |
| `title` | `text` | 1 à 300 caractères |
| `kind` | `text` | `rss` ou `youtube` |
| `refreshed_at` | `timestamptz` | dernière lecture réussie du flux |
| `created_at` | `timestamptz` | `now()` par défaut |

`UNIQUE (id, user_id)` sert de cible à la clé étrangère composite de `feed_items`. 20 abonnements au plus par utilisateur, vérifié par l'API.

### `feed_items`

Derniers articles et vidéos d'un abonnement (A-10). Un rafraîchissement ajoute les nouveaux, met à jour `subscriptions.refreshed_at` et ne garde que les 30 plus récents par abonnement, dans une seule transaction.

| Colonne | Type | Règles |
| --- | --- | --- |
| `id` | `bigint` identity | clé primaire |
| `user_id`, `subscription_id` | `bigint` | FK composite → `subscriptions (id, user_id)`, cascade : même utilisateur garanti |
| `url` | `text` | `http(s)`, 2 048 caractères au plus ; **unique par abonnement** (`feed_items_subscription_url_key`) |
| `title` | `text` | 1 à 300 caractères |
| `kind` | `text` | `article` ou `video` |
| `published_at` | `timestamptz` | date annoncée par le flux, sinon date de la première lecture |
| `dismissed` | `boolean` | `false` par défaut ; `true` : supprimé du fil par l'utilisateur, gardé caché pour qu'un rafraîchissement ne le ramène pas |
| `created_at` | `timestamptz` | `now()` par défaut |

Index `feed_items_user_published_idx (user_id, published_at DESC)` : le fil est lu dans cet ordre.

### `blocked_domains`

| Colonne | Type | Règles |
| --- | --- | --- |
| `domain` | `text` | clé primaire, en minuscules, au moins un point |
| `reason` | `text` | 1 à 300 caractères |

Remplie par [db/init/02-seed.sql](../db/init/02-seed.sql). Un domaine bloque aussi ses sous-domaines (`fr.linkedin.com`) mais pas `notlinkedin.com` : ce contrôle est fait par l'API (A-03). `veille_api` peut seulement la lire.

### `generations`

| Colonne | Type | Règles |
| --- | --- | --- |
| `id` | `bigint` identity | clé primaire |
| `user_id` | `bigint` | FK → `users`, cascade |
| `kind` | `text` | `summary` ou `course` |
| `title` | `text` | 1 à 300 caractères |
| `provider` | `text` | `user`, `gemini`, `openrouter` ou `groq` : fournisseur réellement utilisé |
| `model` | `text` | 1 à 200 caractères |
| `language` | `text` | langue du texte : `fr` (par défaut), `en`, `es`, `de` ou `it` |
| `created_at` | `timestamptz` | `now()` par défaut |

### `generation_sources`

Cartes à l'origine d'une génération, dans l'ordre choisi par l'utilisateur.

| Colonne | Type | Règles |
| --- | --- | --- |
| `generation_id`, `user_id` | `bigint` | FK composite → `generations (id, user_id)`, cascade |
| `card_id`, `user_id` | `bigint` | FK composite → `cards (id, user_id)`, cascade |
| `position` | `smallint` | 0 à 9 (1 à 10 cartes) |

Clé primaire `(generation_id, position)` : deux sources ne peuvent pas avoir la même place. `UNIQUE (generation_id, card_id)` : une carte ne compte qu'une fois. Les deux FK partagent `user_id` : une génération ne peut citer que des cartes de son propriétaire.

Supprimer une carte retire la source correspondante, mais garde la génération (point à confirmer en spec `generation.md`).

### `sections`

| Colonne | Type | Règles |
| --- | --- | --- |
| `generation_id` | `bigint` | FK → `generations`, cascade |
| `position` | `smallint` | 0 à 11 (au plus 12 sections, D-06) |
| `title` | `text` | 1 à 200 caractères hors espaces (`sections_title_len`) |
| `content` | `text` | Markdown, 1 à 20 000 caractères |

Clé primaire `(generation_id, position)`.

## Transaction principale

Créer une génération écrit dans `generations`, puis `generation_sources`, puis `sections`, dans **une seule transaction**, ouverte **après** la réponse du LLM. Si une écriture échoue (par exemple une section au titre vide), PostgreSQL annule tout : il ne reste ni génération vide, ni génération sans ses sources, ni cours incomplet. Le LLM est appelé hors transaction pour ne pas garder des verrous et une connexion ouverts pendant plusieurs secondes.

## Rôles et droits

| Rôle | Rôle dans le projet | Droits |
| --- | --- | --- |
| `POSTGRES_USER` (`mindboard_owner` dans `.env.example`) | propriétaire ; exécute `db/init/` | tous |
| `veille_api` | compte de l'API, créé par [00-roles.sh](../db/init/00-roles.sh) | `CONNECT` sur les deux bases, `USAGE` sur `public`, puis table par table ci-dessous |

| Table | Droits de `veille_api` |
| --- | --- |
| `users` | `SELECT`, `DELETE`, `INSERT` et `UPDATE` limités à `first_name`, `last_name`, `email`, `password_hash` et `recovery_code_hash`, et `UPDATE` à `language` (`id` et `created_at` ne se modifient pas ; `is_admin` ne s'écrit pas, ni à l'inscription ni après) |
| `user_llm_keys` | `SELECT`, `INSERT`, `DELETE`, `UPDATE` limité à `is_active` |
| `categories`, `cards` | `SELECT`, `INSERT`, `UPDATE`, `DELETE` |
| `blocked_domains` | `SELECT`, `INSERT`, `DELETE` (espace admin) |
| `generations` | `SELECT`, `INSERT`, `DELETE` |
| `generation_sources`, `sections` | `SELECT`, `INSERT` (supprimées en cascade par PostgreSQL) |
| `preferences` | `SELECT`, `INSERT`, `DELETE`, `UPDATE` limité à `name`, `frequency` et `refreshed_at` |
| `recommendations` | `SELECT`, `INSERT`, `UPDATE` limité à `status` (supprimées en cascade) |
| `trusted_domains` | `SELECT` |
| `course_progress` | `SELECT`, `INSERT`, `UPDATE` limité à `progress` et `viewed_at` |
| `exercises`, `exercise_options`, `exercise_attempts` | `SELECT`, `INSERT` (supprimées en cascade) |
| `generation_usage` | `SELECT`, `INSERT`, `UPDATE` limité à `day` et `used` (supprimée en cascade) |
| `subscriptions` | `SELECT`, `INSERT`, `DELETE`, `UPDATE` limité à `title`, `site_url` et `refreshed_at` |
| `feed_items` | `SELECT`, `INSERT`, `DELETE` (purge au-delà de 30 éléments par abonnement), `UPDATE` limité à `dismissed` |

`veille_api` ne possède aucune table et ne peut rien créer dans `public` : `DROP TABLE`, `ALTER TABLE` et `CREATE TABLE` sont refusés.

## Bases

- `POSTGRES_DB` (`mindboard`) : développement et démonstration.
- `POSTGRES_TEST_DB` (`mindboard_test`) : tests automatisés de l'API, même schéma et mêmes droits, créée par [03-test-db.sh](../db/init/03-test-db.sh).

## Vérifier en SQL

`bash scripts/recette/recette-bdd.sh` (base lancée) rejoue trois contrôles, sans laisser de données :

1. [01-contraintes.sql](../scripts/recette/01-contraintes.sql) : 21 règles enfreintes en SQL direct, chacune refusée avec le nom de sa contrainte.
2. [02-droits-api.sql](../scripts/recette/02-droits-api.sql) : avec `veille_api`, une insertion réussit ; `DROP TABLE`, `ALTER TABLE`, `CREATE TABLE` et les écritures non accordées sont refusés.
3. [03-transaction.sql](../scripts/recette/03-transaction.sql) : la quatrième écriture d'une génération échoue, et les trois tables restent vides.
