-- Schéma relationnel de MindBoard. Référence : docs/schema.md (à modifier en même temps).
-- Exécuté par le rôle propriétaire, à l'initialisation d'un volume vide.
-- Après une modification : docker compose down -v, puis docker compose up -d (efface les données).
-- Nécessite PostgreSQL 15 ou plus (ON DELETE SET NULL avec liste de colonnes).

BEGIN;

-- ---------------------------------------------------------------------------
-- Utilisateurs
-- ---------------------------------------------------------------------------
CREATE TABLE users (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  first_name    text NOT NULL,
  last_name     text NOT NULL,
  -- L'API enregistre l'email en minuscules : « Ana@x.fr » et « ana@x.fr » sont le même compte
  email         text NOT NULL,
  password_hash text NOT NULL,
  -- Hash argon2id du code de récupération (mot de passe oublié, A-11). NULL : aucun code généré
  recovery_code_hash text,
  -- Écrit seulement par le rôle propriétaire (npm run create-admins) : veille_api n'y a aucun droit d'écriture
  is_admin      boolean NOT NULL DEFAULT false,
  -- Langue dans laquelle l'IA écrit ses résumés et ses cours (A-06, CA-34)
  language      text NOT NULL DEFAULT 'fr',
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_language_check   CHECK (language IN ('fr', 'en', 'es', 'de', 'it')),
  CONSTRAINT users_email_key        UNIQUE (email),
  CONSTRAINT users_email_lowercase  CHECK (email = lower(email)),
  CONSTRAINT users_email_format     CHECK (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND char_length(email) <= 254),
  CONSTRAINT users_first_name_len   CHECK (char_length(btrim(first_name)) BETWEEN 1 AND 100),
  CONSTRAINT users_last_name_len    CHECK (char_length(btrim(last_name)) BETWEEN 1 AND 100),
  CONSTRAINT users_password_hash_nonempty CHECK (password_hash <> ''),
  CONSTRAINT users_recovery_code_hash_nonempty CHECK (recovery_code_hash <> '')
);

-- ---------------------------------------------------------------------------
-- Clés LLM payantes d'un utilisateur, chiffrées en AES-256-GCM par l'API. Aucune active : service gratuit
-- ---------------------------------------------------------------------------
CREATE TABLE user_llm_keys (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id        bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  is_active      boolean NOT NULL,
  base_url       text NOT NULL,
  model          text NOT NULL,
  key_ciphertext bytea NOT NULL,
  key_iv         bytea NOT NULL,
  key_tag        bytea NOT NULL,
  key_last4      text NOT NULL,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_llm_keys_base_url_https CHECK (base_url ~ '^https://[^\s]+$' AND char_length(base_url) <= 500),
  CONSTRAINT user_llm_keys_model_len      CHECK (char_length(btrim(model)) BETWEEN 1 AND 200),
  CONSTRAINT user_llm_keys_iv_len         CHECK (octet_length(key_iv) = 12),
  CONSTRAINT user_llm_keys_tag_len        CHECK (octet_length(key_tag) = 16),
  CONSTRAINT user_llm_keys_last4_len      CHECK (char_length(key_last4) = 4)
);
CREATE INDEX user_llm_keys_user_idx ON user_llm_keys (user_id);
-- Une seule clé active par utilisateur
CREATE UNIQUE INDEX user_llm_keys_one_active ON user_llm_keys (user_id) WHERE is_active;

-- ---------------------------------------------------------------------------
-- Catégories (propres à chaque utilisateur)
-- ---------------------------------------------------------------------------
CREATE TABLE categories (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name       text NOT NULL,
  color      text NOT NULL DEFAULT '#6b7280',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT categories_user_name_key UNIQUE (user_id, name),
  -- Cible des clés étrangères composites : une carte ne peut viser qu'une catégorie du même utilisateur
  CONSTRAINT categories_id_user_key   UNIQUE (id, user_id),
  CONSTRAINT categories_name_len      CHECK (char_length(btrim(name)) BETWEEN 1 AND 50),
  CONSTRAINT categories_color_format  CHECK (color ~ '^#[0-9a-f]{6}$')
);

-- ---------------------------------------------------------------------------
-- Cartes : un lien enregistré, posé sur le whiteboard (un seul whiteboard par utilisateur)
-- ---------------------------------------------------------------------------
CREATE TABLE cards (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  category_id bigint,
  -- URL normalisée par l'API (fragment #… retiré) avant le contrôle des doublons
  url         text NOT NULL,
  domain      text NOT NULL,
  title       text NOT NULL,
  kind        text NOT NULL,
  -- Contenu extrait par l'extension (D-04)
  content     text NOT NULL,
  pos_x       integer NOT NULL DEFAULT 0,
  pos_y       integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cards_user_url_key    UNIQUE (user_id, url),
  CONSTRAINT cards_id_user_key     UNIQUE (id, user_id),
  -- Supprimer la catégorie déclasse la carte (category_id seul passe à NULL, user_id reste)
  CONSTRAINT cards_category_fk     FOREIGN KEY (category_id, user_id)
    REFERENCES categories (id, user_id) ON DELETE SET NULL (category_id),
  CONSTRAINT cards_url_format      CHECK (url ~ '^https?://[^\s]+$' AND char_length(url) <= 2048),
  CONSTRAINT cards_url_no_fragment CHECK (position('#' IN url) = 0),
  CONSTRAINT cards_domain_format   CHECK (domain = lower(domain) AND domain ~ '^[a-z0-9.-]+$' AND char_length(domain) <= 253),
  CONSTRAINT cards_title_len       CHECK (char_length(btrim(title)) BETWEEN 1 AND 300),
  CONSTRAINT cards_kind_check      CHECK (kind IN ('article', 'documentation', 'video', 'post')),
  CONSTRAINT cards_content_len     CHECK (char_length(content) BETWEEN 1 AND 100000),
  CONSTRAINT cards_position_check  CHECK (pos_x BETWEEN 0 AND 100000 AND pos_y BETWEEN 0 AND 100000)
);

CREATE INDEX cards_category_idx ON cards (category_id);

-- ---------------------------------------------------------------------------
-- Domaines interdits (liste commune, gérée par le propriétaire, lue par l'API)
-- Un domaine bloque aussi ses sous-domaines : contrôle fait par l'API (A-03)
-- ---------------------------------------------------------------------------
CREATE TABLE blocked_domains (
  domain text PRIMARY KEY,
  reason text NOT NULL,
  CONSTRAINT blocked_domains_format CHECK (domain = lower(domain) AND domain ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$'),
  CONSTRAINT blocked_domains_reason_len CHECK (char_length(btrim(reason)) BETWEEN 1 AND 300)
);

-- ---------------------------------------------------------------------------
-- Générations : un résumé ou un cours produit par le LLM à partir d'une ou plusieurs cartes
-- Créée en une seule transaction avec ses sources et ses sections, après l'appel au LLM (A-06)
-- ---------------------------------------------------------------------------
CREATE TABLE generations (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind       text NOT NULL,
  title      text NOT NULL,
  -- Fournisseur et modèle réellement utilisés après le relais (A-05)
  provider   text NOT NULL,
  model      text NOT NULL,
  -- Langue du texte : celle choisie par l'utilisateur à ce moment-là
  language   text NOT NULL DEFAULT 'fr',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT generations_language_check CHECK (language IN ('fr', 'en', 'es', 'de', 'it')),
  CONSTRAINT generations_id_user_key UNIQUE (id, user_id),
  CONSTRAINT generations_kind_check  CHECK (kind IN ('summary', 'course')),
  CONSTRAINT generations_title_len   CHECK (char_length(btrim(title)) BETWEEN 1 AND 300),
  CONSTRAINT generations_provider_check CHECK (provider IN ('user', 'groq', 'openrouter', 'gemini')),
  CONSTRAINT generations_model_len   CHECK (char_length(btrim(model)) BETWEEN 1 AND 200)
);

-- Sources d'une génération, dans l'ordre choisi par l'utilisateur (position 0 à 9 : 1 à 10 cartes)
CREATE TABLE generation_sources (
  generation_id bigint NOT NULL,
  user_id       bigint NOT NULL,
  card_id       bigint NOT NULL,
  position      smallint NOT NULL,
  CONSTRAINT generation_sources_pkey PRIMARY KEY (generation_id, position),
  CONSTRAINT generation_sources_card_key UNIQUE (generation_id, card_id),
  -- FK composites : la génération et la carte appartiennent au même utilisateur
  CONSTRAINT generation_sources_generation_fk FOREIGN KEY (generation_id, user_id)
    REFERENCES generations (id, user_id) ON DELETE CASCADE,
  CONSTRAINT generation_sources_card_fk FOREIGN KEY (card_id, user_id)
    REFERENCES cards (id, user_id) ON DELETE CASCADE,
  CONSTRAINT generation_sources_position_check CHECK (position BETWEEN 0 AND 9)
);

CREATE INDEX generation_sources_card_idx ON generation_sources (card_id);

-- Sections d'une génération, dans l'ordre renvoyé par le LLM
CREATE TABLE sections (
  generation_id bigint NOT NULL REFERENCES generations (id) ON DELETE CASCADE,
  position      smallint NOT NULL,
  title         text NOT NULL,
  content       text NOT NULL,
  CONSTRAINT sections_pkey PRIMARY KEY (generation_id, position),
  CONSTRAINT sections_position_check CHECK (position BETWEEN 0 AND 11),
  CONSTRAINT sections_title_len      CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  CONSTRAINT sections_content_len    CHECK (char_length(btrim(content)) BETWEEN 1 AND 20000)
);

-- ---------------------------------------------------------------------------
-- Centres d'intérêt, renseignés dans le profil : un sujet et sa fréquence (A-09)
-- ---------------------------------------------------------------------------
CREATE TABLE preferences (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name         text NOT NULL,
  frequency    text NOT NULL,
  -- Dernier renouvellement des recommandations. NULL : jamais, donc à faire
  refreshed_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT preferences_id_user_key     UNIQUE (id, user_id),
  CONSTRAINT preferences_name_len        CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  CONSTRAINT preferences_frequency_check CHECK (frequency IN ('daily', 'weekly', 'monthly'))
);

-- « SQL » et « sql » sont le même sujet
CREATE UNIQUE INDEX preferences_user_name_key ON preferences (user_id, lower(name));

-- ---------------------------------------------------------------------------
-- Recommandations : un vrai lien trouvé pour un centre d'intérêt, choisi par l'IA (A-09)
-- Écrites avec preferences.refreshed_at dans une seule transaction, après les appels à l'IA
-- ---------------------------------------------------------------------------
CREATE TABLE recommendations (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       bigint NOT NULL,
  preference_id bigint NOT NULL,
  url           text NOT NULL,
  title         text NOT NULL,
  kind          text NOT NULL,
  reason        text NOT NULL,
  status        text NOT NULL DEFAULT 'pending',
  created_at    timestamptz NOT NULL DEFAULT now(),
  -- Un lien n'est proposé qu'une fois à un utilisateur, même s'il l'a supprimé
  CONSTRAINT recommendations_user_url_key  UNIQUE (user_id, url),
  -- FK composite : la recommandation et le centre d'intérêt appartiennent au même utilisateur
  CONSTRAINT recommendations_preference_fk FOREIGN KEY (preference_id, user_id)
    REFERENCES preferences (id, user_id) ON DELETE CASCADE,
  CONSTRAINT recommendations_url_format    CHECK (url ~ '^https?://[^\s]+$' AND char_length(url) <= 2048),
  CONSTRAINT recommendations_title_len     CHECK (char_length(btrim(title)) BETWEEN 1 AND 300),
  CONSTRAINT recommendations_kind_check    CHECK (kind IN ('article', 'documentation', 'video', 'post')),
  CONSTRAINT recommendations_reason_len    CHECK (char_length(btrim(reason)) BETWEEN 1 AND 300),
  CONSTRAINT recommendations_status_check  CHECK (status IN ('pending', 'accepted', 'dismissed', 'expired'))
);

CREATE INDEX recommendations_preference_idx ON recommendations (preference_id);

-- ---------------------------------------------------------------------------
-- Sites vérifiés : les seuls d'où peut venir une recommandation (A-09). Liste gérée par le propriétaire, lue par l'API
-- Un domaine couvre aussi ses sous-domaines
-- ---------------------------------------------------------------------------
CREATE TABLE trusted_domains (
  domain text PRIMARY KEY,
  -- Qui répond du contenu publié sur ce site
  owner  text NOT NULL,
  CONSTRAINT trusted_domains_format    CHECK (domain = lower(domain) AND domain ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$'),
  CONSTRAINT trusted_domains_owner_len CHECK (char_length(btrim(owner)) BETWEEN 1 AND 100)
);

-- ---------------------------------------------------------------------------
-- Suivre un cours (A-12, A-13) : progression de lecture, exercices et réponses
-- ---------------------------------------------------------------------------
CREATE TABLE course_progress (
  generation_id bigint PRIMARY KEY,
  user_id       bigint NOT NULL,
  -- Part du cours déjà lue, en pour cent. Ne recule jamais (A-12)
  progress      smallint NOT NULL,
  viewed_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT course_progress_generation_fk FOREIGN KEY (generation_id, user_id)
    REFERENCES generations (id, user_id) ON DELETE CASCADE,
  CONSTRAINT course_progress_range CHECK (progress BETWEEN 0 AND 100)
);

CREATE INDEX course_progress_recent_idx ON course_progress (user_id, viewed_at DESC);

-- Exercices d'un cours, écrits par l'IA une fois pour toutes
CREATE TABLE exercises (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  generation_id bigint NOT NULL,
  user_id       bigint NOT NULL,
  position      smallint NOT NULL,
  kind          text NOT NULL,
  question      text NOT NULL,
  -- Réponse attendue, montrée seulement après une tentative
  solution      text NOT NULL,
  -- Pour un exercice de code : langage, code de départ, et préparation exécutée avant (tables d'un exercice SQL)
  language      text,
  starter       text,
  setup         text,
  CONSTRAINT exercises_id_user_key  UNIQUE (id, user_id),
  CONSTRAINT exercises_position_key UNIQUE (generation_id, position),
  CONSTRAINT exercises_generation_fk FOREIGN KEY (generation_id, user_id)
    REFERENCES generations (id, user_id) ON DELETE CASCADE,
  CONSTRAINT exercises_position_check CHECK (position BETWEEN 0 AND 9),
  CONSTRAINT exercises_kind_check     CHECK (kind IN ('choice', 'text', 'code')),
  CONSTRAINT exercises_question_len   CHECK (char_length(btrim(question)) BETWEEN 1 AND 5000),
  CONSTRAINT exercises_solution_len   CHECK (char_length(btrim(solution)) BETWEEN 1 AND 10000),
  -- Un langage pour le code, et seulement pour lui
  CONSTRAINT exercises_language_check CHECK ((kind = 'code') = (language IS NOT NULL)),
  CONSTRAINT exercises_code_only      CHECK (kind = 'code' OR (starter IS NULL AND setup IS NULL))
);

-- Choix d'un exercice à choix : une ligne par réponse possible
CREATE TABLE exercise_options (
  exercise_id bigint NOT NULL REFERENCES exercises (id) ON DELETE CASCADE,
  position    smallint NOT NULL,
  content     text NOT NULL,
  is_correct  boolean NOT NULL,
  CONSTRAINT exercise_options_pkey           PRIMARY KEY (exercise_id, position),
  CONSTRAINT exercise_options_position_check CHECK (position BETWEEN 0 AND 7),
  CONSTRAINT exercise_options_content_len    CHECK (char_length(btrim(content)) BETWEEN 1 AND 1000)
);

-- Réponses de l'utilisateur et leur correction. Toutes sont gardées : on peut recommencer
CREATE TABLE exercise_attempts (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  exercise_id bigint NOT NULL,
  user_id     bigint NOT NULL,
  -- Texte ou code. Pour un exercice à choix : positions cochées, séparées par des virgules
  answer      text NOT NULL,
  verdict     text NOT NULL,
  feedback    text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT exercise_attempts_exercise_fk FOREIGN KEY (exercise_id, user_id)
    REFERENCES exercises (id, user_id) ON DELETE CASCADE,
  CONSTRAINT exercise_attempts_answer_len    CHECK (char_length(btrim(answer)) BETWEEN 1 AND 10000),
  CONSTRAINT exercise_attempts_verdict_check CHECK (verdict IN ('correct', 'partial', 'incorrect')),
  CONSTRAINT exercise_attempts_feedback_len  CHECK (char_length(btrim(feedback)) BETWEEN 1 AND 5000)
);

CREATE INDEX exercise_attempts_exercise_idx ON exercise_attempts (exercise_id, id DESC);

-- ---------------------------------------------------------------------------
-- Mes Favoris : abonnements à un flux RSS, Atom ou YouTube (A-10)
-- ---------------------------------------------------------------------------
CREATE TABLE subscriptions (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  feed_url     text NOT NULL,
  site_url     text,
  title        text NOT NULL,
  kind         text NOT NULL,
  -- Dernière lecture réussie du flux. NULL : jamais
  refreshed_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subscriptions_id_user_key    UNIQUE (id, user_id),
  -- Un même flux n'est suivi qu'une fois par utilisateur
  CONSTRAINT subscriptions_user_feed_key  UNIQUE (user_id, feed_url),
  CONSTRAINT subscriptions_feed_url_format CHECK (feed_url ~ '^https?://[^\s#]+$' AND char_length(feed_url) <= 2048),
  CONSTRAINT subscriptions_site_url_format CHECK (site_url ~ '^https?://[^\s]+$' AND char_length(site_url) <= 2048),
  CONSTRAINT subscriptions_title_len      CHECK (char_length(btrim(title)) BETWEEN 1 AND 300),
  CONSTRAINT subscriptions_kind_check     CHECK (kind IN ('rss', 'youtube'))
);

-- ---------------------------------------------------------------------------
-- Derniers articles et vidéos d'un abonnement (A-10)
-- Ajouts, date de lecture et purge écrits dans une seule transaction, après la lecture des flux
-- ---------------------------------------------------------------------------
CREATE TABLE feed_items (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id         bigint NOT NULL,
  subscription_id bigint NOT NULL,
  url             text NOT NULL,
  title           text NOT NULL,
  kind            text NOT NULL,
  published_at    timestamptz NOT NULL DEFAULT now(),
  -- Supprimé du fil par l'utilisateur : gardé caché, pour qu'un rafraîchissement ne le ramène pas
  dismissed       boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  -- Un lien n'apparaît qu'une fois par abonnement, même relu à chaque rafraîchissement
  CONSTRAINT feed_items_subscription_url_key UNIQUE (subscription_id, url),
  -- FK composite : l'élément et l'abonnement appartiennent au même utilisateur
  CONSTRAINT feed_items_subscription_fk FOREIGN KEY (subscription_id, user_id)
    REFERENCES subscriptions (id, user_id) ON DELETE CASCADE,
  CONSTRAINT feed_items_url_format CHECK (url ~ '^https?://[^\s#]+$' AND char_length(url) <= 2048),
  CONSTRAINT feed_items_title_len  CHECK (char_length(btrim(title)) BETWEEN 1 AND 300),
  CONSTRAINT feed_items_kind_check CHECK (kind IN ('article', 'video'))
);

-- Le fil se lit par utilisateur, du plus récent au plus ancien
CREATE INDEX feed_items_user_published_idx ON feed_items (user_id, published_at DESC);

-- ---------------------------------------------------------------------------
-- Résumés et cours demandés dans la journée (B-15) : une ligne par utilisateur, remise à 1 chaque nouveau jour
-- ---------------------------------------------------------------------------
CREATE TABLE generation_usage (
  user_id bigint PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  day     date NOT NULL,
  used    integer NOT NULL,
  CONSTRAINT generation_usage_used_positive CHECK (used >= 0)
);

-- ---------------------------------------------------------------------------
-- Droits de veille_api : le strict nécessaire, table par table
-- (les suppressions en cascade sont faites par PostgreSQL, sans droit DELETE sur les tables filles)
-- ---------------------------------------------------------------------------
-- users : l'API crée, lit, supprime un compte, et n'écrit que ces colonnes
-- (id et created_at restent figés ; is_admin n'est écrit que par le rôle propriétaire)
GRANT SELECT, DELETE                 ON users              TO veille_api;
GRANT INSERT (first_name, last_name, email, password_hash, recovery_code_hash) ON users TO veille_api;
GRANT UPDATE (first_name, last_name, email, password_hash, recovery_code_hash, language) ON users TO veille_api;
GRANT SELECT, INSERT, DELETE         ON user_llm_keys      TO veille_api;
GRANT UPDATE (is_active)             ON user_llm_keys      TO veille_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON categories         TO veille_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON cards              TO veille_api;
GRANT SELECT, INSERT, DELETE         ON blocked_domains    TO veille_api; -- espace admin
GRANT SELECT, INSERT, DELETE         ON generations        TO veille_api;
GRANT SELECT, INSERT                 ON generation_sources TO veille_api;
GRANT SELECT, INSERT                 ON sections           TO veille_api;
GRANT SELECT, INSERT, DELETE         ON preferences        TO veille_api;
GRANT UPDATE (name, frequency, refreshed_at) ON preferences TO veille_api;
GRANT SELECT, INSERT                 ON recommendations    TO veille_api;
GRANT UPDATE (status)                ON recommendations    TO veille_api;
GRANT SELECT                         ON trusted_domains    TO veille_api;
GRANT SELECT, INSERT                 ON course_progress    TO veille_api;
GRANT UPDATE (progress, viewed_at)   ON course_progress    TO veille_api;
GRANT SELECT, INSERT                 ON exercises          TO veille_api;
GRANT SELECT, INSERT                 ON exercise_options   TO veille_api;
GRANT SELECT, INSERT                 ON exercise_attempts  TO veille_api;
GRANT SELECT, INSERT, DELETE         ON subscriptions      TO veille_api;
GRANT UPDATE (title, site_url, refreshed_at) ON subscriptions TO veille_api;
GRANT SELECT, INSERT, DELETE         ON feed_items         TO veille_api; -- DELETE : purge au-delà de 30 par source
GRANT UPDATE (dismissed)             ON feed_items         TO veille_api;
GRANT SELECT, INSERT, UPDATE (day, used) ON generation_usage TO veille_api;

COMMIT;
