-- A-09 : ajoute les recommandations à une base déjà créée, sans toucher aux données existantes.
-- À exécuter une fois, avec le rôle propriétaire. Une base créée depuis db/init/ contient déjà ces tables.
-- docker compose exec -T db psql -U mindboard_owner -d mindboard -v ON_ERROR_STOP=1 < db/maj/A-09-recommandations.sql

BEGIN;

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

GRANT SELECT, INSERT, DELETE         ON preferences        TO veille_api;
GRANT UPDATE (name, frequency, refreshed_at) ON preferences TO veille_api;
GRANT SELECT, INSERT                 ON recommendations    TO veille_api;
GRANT UPDATE (status)                ON recommendations    TO veille_api;

COMMIT;
