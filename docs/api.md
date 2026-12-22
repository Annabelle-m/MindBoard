# Contrat d'API

> Référence de toutes les routes (E-02). Une route ajoutée ou modifiée est décrite ici **avant** d'être développée. Les règles détaillées et les critères d'acceptation sont dans [docs/specs/](specs/) ; le modèle de données dans [schema.md](schema.md).

## Généralités

- **URL de base** : configurable dans l'extension (page d'options) ; par défaut l'API hébergée `https://mindboard-api.vercel.app` ([docs/config/vercel.md](config/vercel.md)), `http://localhost:3000` en développement.
- **Format** : JSON en entrée et en sortie (`Content-Type: application/json`), UTF-8. Dates au format ISO 8601 (`2026-12-15T09:00:00.000Z`). Identifiants : nombres entiers.
- **Authentification** : `Authorization: Bearer <jeton>` sur toutes les routes sauf `GET /health`, `POST /auth/register`, `POST /auth/login` et `POST /auth/reset-password`. Jeton JWT HS256 valable 30 jours. S'il a plus de 24 h, la réponse contient un nouveau jeton dans `X-Session-Token`, à utiliser à la place ([D-03](tasks/lot-0-cadrage.md)).
- **Clé LLM à sec** : quand la clé de l'utilisateur a répondu 429 ou 402 et qu'un fournisseur gratuit a pris le relais, la réponse réussie de `POST /generations`, `POST /generations/:id/exercises`, `POST /exercises/:id/attempts` et `POST /recommendations/refresh` contient `X-LLM-Warning: user-key-quota` ([cle-api CA-18](specs/cle-api.md)).
- **Taille des corps** : 512 Ko au plus (au-delà : 413). Les champs inconnus sont refusés (400).
- **Propriété** : chaque route ne voit que les données de l'utilisateur du jeton. Une ressource qui n'existe pas **ou** qui appartient à un autre utilisateur renvoie la même réponse 404, pour ne rien révéler.
- **CORS** : non activé. L'extension appelle l'API depuis ses propres pages grâce à `host_permissions` (Chrome et Firefox ne lui appliquent pas CORS) ; un site web ne peut donc pas lire les réponses de l'API.

### Erreurs

Toutes les erreurs ont la même forme, sans détail SQL ni trace :

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Le titre est obligatoire.", "details": [{ "field": "title", "issue": "required" }] } }
```

| Statut | `code` | Quand |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | corps, paramètre ou requête invalide (`details` liste les champs) |
| 401 | `UNAUTHORIZED` | jeton absent, invalide ou expiré ; identifiants incorrects |
| 403 | `WRONG_PASSWORD` | mot de passe actuel faux, quand une route le demande (`PATCH /me`, `DELETE /me`) |
| 403 | `FORBIDDEN` | route `/admin/*` appelée par un compte qui n'est pas admin |
| 403 | `ADMIN_PROTECTED` | suppression d'un compte admin par `DELETE /admin/users/:id` |
| 403 | `REGISTRATION_CLOSED` | inscription refusée : le nombre maximal de comptes est atteint |
| 404 | `NOT_FOUND` | ressource absente ou appartenant à un autre utilisateur ; route inconnue |
| 409 | `EMAIL_TAKEN`, `CARD_EXISTS`, `CATEGORY_EXISTS`, `DOMAIN_ALREADY_BLOCKED`, `PREFERENCE_EXISTS`, `TOO_MANY_PREFERENCES`, `SUBSCRIPTION_EXISTS`, `TOO_MANY_SUBSCRIPTIONS` | doublon (pour `CARD_EXISTS`, `details.card_id` donne la carte existante) |
| 409 | `NOT_A_COURSE` | progression ou exercices demandés sur un résumé |
| 413 | `PAYLOAD_TOO_LARGE` | corps de plus de 512 Ko, ou `content` de plus de 100 000 caractères |
| 422 | `DOMAIN_BLOCKED` | URL d'un domaine interdit ou d'un de ses sous-domaines |
| 422 | `NO_FEED` | l'adresse n'est ni un flux RSS ou Atom, ni une page qui en annonce un (favoris) |
| 422 | `ADDRESS_NOT_ALLOWED` | adresse non publique : machine, réseau local, adresse réservée (favoris) |
| 502 | `FEED_UNAVAILABLE` | site injoignable, en erreur, trop lent ou réponse trop grosse (favoris) |
| 503 | `LLM_UNAVAILABLE` | aucun fournisseur LLM n'a produit de réponse valide. Si la clé de l'utilisateur n'avait plus de crédits, le message le dit et `details` vaut `{ "user_key_exhausted": true, "free_service_exhausted": false }` |
| 503 | `LLM_QUOTA_EXCEEDED` | tous les fournisseurs gratuits ont répondu 429 ou 402 : crédits épuisés. `details` : `{ "user_key_exhausted", "free_service_exhausted": true }` ; le message nomme la clé de l'utilisateur si elle est aussi à sec ([cle-api CA-19](specs/cle-api.md)) |
| 503 | `SEARCH_UNAVAILABLE` | aucune recherche publique n'a répondu (recommandations) |
| 429 | `DAILY_LIMIT_REACHED` | le compte a atteint sa limite de résumés et de cours du jour |
| 500 | `INTERNAL_ERROR` | erreur inattendue (journalisée côté serveur, message générique) |

Pour un 400 `VALIDATION_ERROR` sur le corps, un paramètre ou un filtre, `details` contient une entrée par champ en cause : `{ "field", "issue" }`. Valeurs d'`issue` : `required` (champ absent), `unknown` (champ non prévu), `too_small`, `too_big`, `invalid_format`, `invalid_type`, `invalid_value` (valeur hors de la liste permise). `details` est absent si le corps n'est pas du JSON lisible.

## Santé

### `GET /health`

Vérifie que l'API répond et que la base est joignable. Sans authentification.

- **200** `{ "status": "ok" }` · **503** `{ "error": { "code": "DATABASE_UNAVAILABLE", … } }`

## Authentification — [spec](specs/auth.md)

### `POST /auth/register`

```json
{ "first_name": "Ana", "last_name": "Martin", "email": "Ana@Exemple.fr", "password": "au-moins-8" }
```

- `first_name`, `last_name` : 1 à 100 caractères après suppression des espaces autour. `email` : format valide, 254 caractères au plus, mis en minuscules. `password` : 8 à 128 caractères.
- **201** `{ "user": User, "recovery_code": "K7QF-2M9X-HD4R-8WZN" }` · **400** · **403** `REGISTRATION_CLOSED` · **409** `EMAIL_TAKEN`
- `recovery_code` est le code de récupération du compte ([mot de passe oublié](specs/auth.md#mot-de-passe-oublié)). Il n'est renvoyé **qu'une fois** : seul son hash est conservé.

### `POST /auth/login`

```json
{ "email": "ana@exemple.fr", "password": "au-moins-8" }
```

- **200** `{ "token": "eyJ…", "expires_at": "…", "user": User }`
- **401** `UNAUTHORIZED`, identique pour un email inconnu et un mauvais mot de passe.

### `POST /auth/reset-password`

Mot de passe oublié : remplace le mot de passe grâce au code de récupération, sans jeton.

```json
{ "email": "ana@exemple.fr", "recovery_code": "k7qf 2m9x hd4r 8wzn", "new_password": "au-moins-8" }
```

- `recovery_code` : 16 caractères de l'alphabet du code ; casse, espaces et tirets ignorés. `new_password` : 8 à 128 caractères.
- **200** `{ "recovery_code": "…" }` : le code utilisé ne vaut plus rien, un nouveau code est renvoyé, une seule fois. L'utilisateur se connecte ensuite avec `POST /auth/login`.
- **400** · **401** `INVALID_RECOVERY_CODE`, identique pour un email inconnu, un compte sans code et un mauvais code. Rien n'est modifié.

### `POST /me/recovery-code`

Génère un nouveau code de récupération (comptes créés avant A-11, code perdu). L'ancien ne vaut plus rien.

```json
{ "password": "mot-de-passe-actuel" }
```

- **201** `{ "recovery_code": "…" }`, renvoyé une seule fois · **400** · **403** `WRONG_PASSWORD`

### `GET /me`

- **200** `{ "user": User }`

### `PATCH /me`

```json
{ "first_name": "Ana", "last_name": "Martin", "email": "ana@exemple.fr", "new_password": "au-moins-8", "current_password": "mot-de-passe-actuel" }
```

- Au moins un champ parmi `first_name`, `last_name`, `email` et `new_password`. Mêmes règles qu'à l'inscription. Les champs absents ne changent pas.
- `current_password` est **obligatoire dès que `email` ou `new_password` est envoyé**, et inutile pour les noms.
- **200** `{ "user": User }` · **400** · **403** `WRONG_PASSWORD` · **409** `EMAIL_TAKEN`
- Changer le mot de passe refuse tous les jetons déjà émis (401). La réponse contient le nouveau jeton de cet appareil dans `X-Session-Token`.

### `GET /me/language` et `PUT /me/language`

```json
{ "language": "en" }
```

- Langue dans laquelle l'IA écrit les prochains résumés et cours : `fr` (par défaut), `en`, `es`, `de` ou `it`. Les textes déjà écrits ne changent pas.
- **200** `{ "language": "en" }` · **400**

### `DELETE /me`

```json
{ "password": "mot-de-passe-actuel" }
```

Supprime le compte **et toutes ses données** : cartes, catégories, résumés et cours, clé LLM. Irréversible.

- **204** · **400** · **403** `WRONG_PASSWORD`. Le jeton cesse ensuite de fonctionner (401).

`User` : `{ "id": 1, "first_name": "Ana", "last_name": "Martin", "email": "ana@exemple.fr", "created_at": "…", "is_admin": false, "has_recovery_code": true }`. `password_hash` n'est jamais renvoyé. `has_recovery_code` indique si le compte a un code de récupération (le code lui-même n'est jamais relu).

## Cartes — [spec](specs/cartes.md)

`Card` : `{ "id", "url", "domain", "title", "kind", "category_id", "pos_x", "pos_y", "created_at" }`.
`CardDetail` : `Card` + `"content"`.

### `GET /cards`

Toutes les cartes de l'utilisateur, sans leur contenu, triées par `created_at` puis `id`.

- Filtre facultatif : `?category_id=12`, ou `?category_id=none` pour les cartes non rangées.
- **200** `{ "cards": [Card, …] }`

### `POST /cards`

```json
{ "url": "https://exemple.fr/article#intro", "title": "…", "kind": "article", "content": "…", "category_id": 12, "pos_x": 40, "pos_y": 80 }
```

- `url` : `http` ou `https`, 2 048 caractères au plus. L'API retire le fragment (`#intro`), met le domaine en minuscules, retire son éventuel point final (`linkedin.com.`) et calcule `domain`. Un hôte hors du format `a-z 0-9 . -` (adresse IPv6, par exemple) est refusé (400).
- `title` : 1 à 300 caractères. `kind` : `article`, `documentation`, `video` ou `post`. `content` : 1 à 100 000 caractères.
- `category_id` : facultatif (par défaut : `null`, donc sans catégorie).
- `pos_x`, `pos_y` : facultatifs. Sans position, la carte prend la première place libre du whiteboard (4 par ligne, de gauche à droite puis de haut en bas), sans recouvrir une carte de l'utilisateur. Positions entières de 0 à 100 000.
- **201** `{ "card": CardDetail }` · **400** · **404** (catégorie d'un autre) · **409** `CARD_EXISTS` · **413** · **422** `DOMAIN_BLOCKED`

### `GET /cards/:id`

- **200** `{ "card": CardDetail }` · **404**

### `PATCH /cards/:id`

Au moins un champ parmi `title`, `kind`, `category_id` (`null` pour déclasser), `pos_x`, `pos_y`. L'URL ne se modifie pas ; le contenu se remplace par `PUT /cards/:id/content`.

- **200** `{ "card": Card }` · **400** · **404**

### `PUT /cards/:id/content`

```json
{ "content": "Texte de la page, ou transcription de la vidéo" }
```

Remplace le contenu d'une carte, par exemple pour ajouter la transcription d'une vidéo déjà enregistrée. Mêmes règles qu'à la création. Les résumés et cours existants ne changent pas.

- **204** · **400** · **404** · **413** (plus de 100 000 caractères)

### `DELETE /cards/:id`

Supprime la carte. Les résumés et cours qui la citent sont conservés ; elle disparaît de leurs sources (voir [generation.md](specs/generation.md)).

- **204** · **404**

## Catégories — [spec](specs/categories.md)

`Category` : `{ "id", "name", "color", "card_count", "created_at" }`.

### `GET /categories`

- **200** `{ "categories": [Category, …] }`, triées par nom.

### `POST /categories`

```json
{ "name": "Bases de données", "color": "#3366cc" }
```

- `name` : 1 à 50 caractères après suppression des espaces autour. `color` : facultative, `#rrggbb` (mise en minuscules), `#6b7280` par défaut.
- **201** `{ "category": Category }` · **400** · **409** `CATEGORY_EXISTS`

### `PATCH /categories/:id`

`name` et/ou `color`.

- **200** `{ "category": Category }` · **400** · **404** · **409** `CATEGORY_EXISTS`

### `DELETE /categories/:id`

Supprime la catégorie ; ses cartes sont conservées et deviennent non rangées.

- **204** · **404**

## Résumés et cours — [spec](specs/generation.md)

`GenerationSummary` : `{ "id", "kind", "title", "provider", "model", "created_at" }`.
`Generation` : `GenerationSummary` + `"sources": [{ "position", "card_id", "url", "title" }]` triées par `position` + `"sections": [{ "position", "title", "content" }]` triées par `position`.

### `POST /generations`

```json
{ "kind": "course", "level": "beginner", "card_ids": [42, 17, 8] }
```

- `kind` : `summary` ou `course`. `card_ids` : 1 à 10 identifiants distincts ; leur ordre devient l'ordre des sources (position 0, 1, 2…).
- `level` : facultatif : `beginner`, `experienced` ou `expert`. Il est rappelé à la fin du titre.
- `length` : facultatif, pour un résumé seulement : `short` (concis, l'essentiel) ou `detailed` (détaillé). Elle est rappelée à la fin du titre.
- Le texte est écrit dans la langue du compte (`PUT /me/language`), quelle que soit celle des pages.
- Peut prendre plusieurs dizaines de secondes (appel au LLM, relais entre fournisseurs).
- **201** `{ "generation": Generation }` · **400** · **404** (une carte absente, d'un autre utilisateur, ou supprimée pendant la génération) · **429** `DAILY_LIMIT_REACHED` · **503** `LLM_UNAVAILABLE`

### `GET /generations`

- Filtre facultatif : `?card_id=42` (générations dont cette carte est une source).
- **200** `{ "generations": [GenerationSummary, …] }`, les plus récentes d'abord.

### `GET /generations/:id`

- **200** `{ "generation": Generation }` · **404**

### `DELETE /generations/:id`

- **204** · **404**

## Suivre un cours — [spec](specs/cours.md)

Ces routes ne concernent que les cours : sur un résumé, **409** `NOT_A_COURSE`.

### `PUT /generations/:id/progress`

```json
{ "read": 40 }
```

- Note la consultation du cours et la part déjà lue, de 0 à 100. Une valeur plus petite que l'actuelle ne la fait pas reculer.
- **200** `{ "progress": 20 }` : progression du cours, moitié lecture, moitié exercices auxquels l'utilisateur a répondu · **400** · **404** · **409** `NOT_A_COURSE`

### `GET /courses/recent`

- **200** `{ "courses": [{ "id", "title", "language", "progress", "viewed_at", "source": { "title", "url" } | null }, …] }` : 6 au plus, du dernier consulté au plus ancien. `source` est la première carte du cours.

### `GET /generations/:id/exercises` et `POST /generations/:id/exercises`

`Exercise` : `{ "id", "position", "kind": "choice" | "text" | "code", "question", "options": ["…"], "multiple": true, "language", "starter", "setup", "attempt": Attempt | null }`. `options` est vide sauf pour `choice` ; `language`, `starter` et `setup` valent `null` sauf pour `code`.
`Attempt` : `{ "answer": "…" , "selected": [0, 2], "verdict": "correct" | "partial" | "incorrect", "feedback", "solution", "correct_options": [0], "created_at" }`. C'est la dernière réponse ; la solution n'apparaît que là.

- `GET` : **200** `{ "exercises": [Exercise, …] }`, vide s'ils ne sont pas encore créés · **404** · **409**
- `POST`, sans corps : crée les exercices avec l'IA (une trentaine de secondes) → **201**, ou renvoie ceux qui existent → **200** · **404** · **409** · **503** `LLM_UNAVAILABLE`

### `POST /exercises/:id/attempts`

```json
{ "answer": "SELECT * FROM clients;", "output": "3 lignes" }
```

- Pour un exercice à choix : `{ "selected": [0, 2] }`, positions des choix cochés. Sinon : `answer`, 1 à 10 000 caractères, et `output` facultatif, le résultat de l'exécution (10 000 caractères au plus).
- **201** `{ "attempt": Attempt }` · **400** · **404** · **503** `LLM_UNAVAILABLE`, rien n'est enregistré

## Centres d'intérêt et recommandations — [spec](specs/recommandations.md)

`Preference` : `{ "id", "name", "frequency", "created_at" }`. `frequency` : `daily`, `weekly` ou `monthly`.
`Recommendation` : `{ "id", "preference_id", "subject", "url", "title", "kind", "reason", "created_at" }`. `subject` est le nom du centre d'intérêt.

### `GET /preferences`

- **200** `{ "preferences": [Preference, …] }`, triés par nom.

### `POST /preferences`

```json
{ "name": "PostgreSQL", "frequency": "weekly" }
```

- `name` : 1 à 80 caractères. Les deux champs sont obligatoires.
- **201** `{ "preference": Preference }` · **400** · **409** `PREFERENCE_EXISTS` (même nom, sans tenir compte des majuscules) ou `TOO_MANY_PREFERENCES` (10 au plus)

### `PATCH /preferences/:id`

- Au moins un champ parmi `name` et `frequency`. Changer `name` rend le sujet à renouveler.
- **200** `{ "preference": Preference }` · **400** · **404** · **409** `PREFERENCE_EXISTS`

### `DELETE /preferences/:id`

- Supprime aussi ses recommandations. **204** · **404**

### `GET /recommendations`

- **200** `{ "recommendations": [Recommendation, …], "preferences": 3, "due": 1 }` : propositions en attente, les plus récentes d'abord ; nombre de centres d'intérêt ; nombre de ceux à renouveler, 0 si un renouvellement a déjà eu lieu aujourd'hui.

### `POST /recommendations/refresh`

- Sans corps. Cherche 3 nouveaux liens pour un sujet à renouveler, tiré au hasard ; un renouvellement par jour au plus. Peut prendre une trentaine de secondes. Rien à renouveler : répond tout de suite.
- **200** même réponse que `GET /recommendations` · **503** `LLM_UNAVAILABLE` ou `SEARCH_UNAVAILABLE` : rien n'est écrit.

### `PATCH /recommendations/:id`

```json
{ "status": "accepted" }
```

- `status` : `accepted` (gardée, résumé ou cours) ou `dismissed` (supprimée).
- **204** · **400** · **404**

## Mes Favoris — [spec](specs/favoris.md)

`Subscription` : `{ "id", "title", "feed_url", "site_url", "kind", "refreshed_at", "created_at" }`. `kind` : `rss` (RSS ou Atom) ou `youtube`. `site_url` peut être `null`.
`FeedItem` : `{ "id", "subscription_id", "source", "url", "title", "kind", "published_at", "saved" }`. `source` est le titre de l'abonnement ; `kind` vaut `article` ou `video` ; `saved` est vrai si le lien est déjà une carte.

### `GET /subscriptions`

- **200** `{ "subscriptions": [Subscription, …] }`, triés par titre.

### `POST /subscriptions`

```json
{ "url": "https://blog.exemple.fr/" }
```

- `url` : adresse `http(s)` d'un flux RSS ou Atom, ou d'une page qui en annonce un. L'API lit l'adresse (8 s, 2 Mo, 3 redirections au plus), puis enregistre l'abonnement et ses éléments dans une transaction.
- **201** `{ "subscription": Subscription }` · **400** · **409** `SUBSCRIPTION_EXISTS` ou `TOO_MANY_SUBSCRIPTIONS` (20 au plus) · **422** `NO_FEED`, `DOMAIN_BLOCKED` ou `ADDRESS_NOT_ALLOWED` · **502** `FEED_UNAVAILABLE`

### `DELETE /subscriptions/:id`

- Supprime aussi ses éléments. **204** · **404**

### `POST /subscriptions/refresh`

```json
{ "force": true }
```

- Corps facultatif. Relit les abonnements lus il y a plus de 30 minutes ; avec `force`, tous.
- **200** `{ "items": [FeedItem, …], "due": 0, "failed": [3] }` : comme `GET /feed`, plus les identifiants des abonnements dont le flux n'a pas pu être lu.

### `DELETE /feed/:id`

- Supprime un élément du fil : il est caché, et un rafraîchissement ne le ramène pas. **204** · **404** (élément d'un autre utilisateur ou inconnu)

### `GET /feed`

- Filtre facultatif `?subscription=<id>`.
- **200** `{ "items": [FeedItem, …], "due": 2 }` : éléments non supprimés, 100 au plus, les plus récents d'abord ; `due` compte les abonnements à relire. **404** si l'abonnement filtré n'existe pas ou n'est pas à l'utilisateur.

## Clé LLM de l'utilisateur — [spec](specs/cle-api.md)

### `GET /me/llm-keys`

- **200** `{ "llm_keys": [{ "id": 1, "base_url": "https://…", "model": "…", "key_last4": "1234", "active": true, "updated_at": "…" }] }`, de la plus ancienne à la plus récente. Aucune active : service gratuit.
- La clé elle-même n'est jamais renvoyée.

### `POST /me/llm-keys`

```json
{ "base_url": "https://api.openai.com/v1", "model": "gpt-4o-mini", "api_key": "sk-…" }
```

- Ajoute une clé et l'active ; les autres sont gardées, inactives. Les trois champs sont obligatoires. `base_url` : `https://` uniquement, 500 caractères au plus, sans identifiant, requête (`?`) ni fragment (`#`) ; les `/` finaux sont retirés. `model` : 1 à 200 caractères. `api_key` : 8 à 500 caractères ASCII visibles, sans espace.
- **201** `{ "llm_key": { … } }` · **400** · **409** `TOO_MANY_KEYS` : 5 clés au plus.

### `PATCH /me/llm-keys/:id`

```json
{ "active": true }
```

- `true` : utilise cette clé, et désactive celle qui l'était. `false` : la garde sans l'utiliser, retour au service gratuit.
- **200** `{ "llm_key": { … } }` · **400** · **404**

### `DELETE /me/llm-keys/:id`

- **204** · **404**. Supprimer la clé active revient au service gratuit.

## Administration — [spec](specs/admin.md)

Réservé aux comptes dont `is_admin` vaut `true`, relu en base à chaque requête. Sans jeton : **401** ; compte non admin : **403** `FORBIDDEN`. Exception assumée à la règle de propriété : ces routes voient tous les utilisateurs, mais jamais le contenu de leurs cartes, générations ou clés.

### `GET /admin/stats`

- **200** `{ "stats": { "users": 12, "admins": 2, "cards": 140, "summaries": 30, "courses": 8, "blocked_domains": 2 } }`

### `GET /admin/users`

- **200** `{ "users": [{ "id", "first_name", "last_name", "email", "created_at", "is_admin", "card_count", "generation_count" }] }`, du plus récent au plus ancien.

### `DELETE /admin/users/:id`

- Supprime le compte et, en cascade, toutes ses données.
- **204** · **400** identifiant invalide · **403** `ADMIN_PROTECTED` si le compte est admin (y compris soi-même : passer par `DELETE /me`) · **404**

### `GET /admin/blocked-domains`

- **200** `{ "blocked_domains": [{ "domain": "linkedin.com", "reason": "…" }] }`, triés par domaine.

### `POST /admin/blocked-domains`

```json
{ "domain": "www.Exemple.fr", "reason": "Conditions d'utilisation : réutilisation interdite" }
```

- `domain` : espaces retirés, mis en minuscules, `www.` initial retiré, puis au format `exemple.fr` (lettres, chiffres, tirets, au moins un point). `reason` : 1 à 300 caractères.
- **201** `{ "blocked_domain": { "domain": "exemple.fr", "reason": "…" } }` · **400** · **409** `DOMAIN_ALREADY_BLOCKED`
- Bloque aussi les sous-domaines pour les prochains `POST /cards` ; les cartes existantes restent.

### `DELETE /admin/blocked-domains/:domain`

- **204** · **404**
