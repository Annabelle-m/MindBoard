-- Base hébergée sur Supabase (docs/config/supabase.md), étape 1 sur 3.
-- À exécuter dans le SQL Editor (rôle postgres), AVANT db/init/01-schema.sql et db/init/02-seed.sql.
-- Équivalent de db/init/00-roles.sh, sans le REVOKE sur la base : les rôles internes de Supabase en ont besoin.
-- Remplacer MOT_DE_PASSE_API par la valeur de API_DB_PASSWORD, puis ne pas enregistrer le snippet.

CREATE ROLE veille_api LOGIN PASSWORD 'MOT_DE_PASSE_API'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
GRANT USAGE ON SCHEMA public TO veille_api;
