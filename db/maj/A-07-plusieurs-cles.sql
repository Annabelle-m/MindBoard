-- A-07 : plusieurs clés LLM par utilisateur, une active au plus, sans toucher aux données existantes.
-- À exécuter une fois, avec le rôle propriétaire, au moment où la nouvelle version de l'API est mise en ligne :
-- l'ancienne ne peut plus enregistrer de clé ensuite (le reste fonctionne).
-- docker compose exec -T db psql -U mindboard_owner -d mindboard -v ON_ERROR_STOP=1 < db/maj/A-07-plusieurs-cles.sql

BEGIN;

ALTER TABLE user_llm_keys DROP CONSTRAINT user_llm_keys_pkey;
ALTER TABLE user_llm_keys ADD COLUMN id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY;
-- Une clé déjà enregistrée était utilisée : elle reste active
ALTER TABLE user_llm_keys ADD COLUMN is_active boolean NOT NULL DEFAULT true;
ALTER TABLE user_llm_keys ALTER COLUMN is_active DROP DEFAULT;

CREATE INDEX user_llm_keys_user_idx ON user_llm_keys (user_id);
CREATE UNIQUE INDEX user_llm_keys_one_active ON user_llm_keys (user_id) WHERE is_active;

REVOKE UPDATE ON user_llm_keys FROM veille_api;
GRANT UPDATE (is_active) ON user_llm_keys TO veille_api;

COMMIT;
