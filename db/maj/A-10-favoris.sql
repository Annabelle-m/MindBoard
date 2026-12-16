-- A-10 : ajoute les abonnements de Mes Favoris à une base déjà créée, sans toucher aux données existantes.
-- À exécuter une fois, avec le rôle propriétaire (sur Supabase : SQL Editor), puis rejouer db/supabase/03-apres-schema.sql.
-- Une base créée depuis db/init/ contient déjà ces tables.
-- docker compose exec -T db psql -U mindboard_owner -d mindboard -v ON_ERROR_STOP=1 < db/maj/A-10-favoris.sql

BEGIN;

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

GRANT SELECT, INSERT, DELETE         ON subscriptions      TO veille_api;
GRANT UPDATE (title, site_url, refreshed_at) ON subscriptions TO veille_api;
GRANT SELECT, INSERT, DELETE         ON feed_items         TO veille_api; -- DELETE : purge au-delà de 30 par source
GRANT UPDATE (dismissed)             ON feed_items         TO veille_api;

COMMIT;
