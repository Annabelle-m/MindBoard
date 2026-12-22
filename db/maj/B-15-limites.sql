-- B-15 : compteur de résumés et de cours par jour, ajouté à une base déjà créée sans toucher aux données existantes.
-- À exécuter une fois, avec le rôle propriétaire (sur Neon : SQL Editor), AVANT de lancer la nouvelle version de l'API.
-- docker compose exec -T db psql -U mindboard_owner -d mindboard -v ON_ERROR_STOP=1 < db/maj/B-15-limites.sql

BEGIN;

CREATE TABLE generation_usage (
  user_id bigint PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  day     date NOT NULL,
  used    integer NOT NULL,
  CONSTRAINT generation_usage_used_positive CHECK (used >= 0)
);
GRANT SELECT, INSERT, UPDATE (day, used) ON generation_usage TO veille_api;

COMMIT;
