-- Base hébergée sur Supabase (docs/config/supabase.md), étape 3 sur 3.
-- À exécuter dans le SQL Editor (rôle postgres), APRÈS db/init/01-schema.sql et db/init/02-seed.sql.

-- L'API REST de Supabase passe par les rôles anon et authenticated : ils n'ont aucun droit sur nos tables
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;

-- Supabase active la RLS sur chaque nouvelle table. Sans politique, elle bloque veille_api.
-- La sécurité repose ici sur les GRANT de veille_api et sur le filtrage par utilisateur dans l'API.
ALTER TABLE users              DISABLE ROW LEVEL SECURITY;
ALTER TABLE user_llm_keys      DISABLE ROW LEVEL SECURITY;
ALTER TABLE categories         DISABLE ROW LEVEL SECURITY;
ALTER TABLE cards              DISABLE ROW LEVEL SECURITY;
ALTER TABLE blocked_domains    DISABLE ROW LEVEL SECURITY;
ALTER TABLE generations        DISABLE ROW LEVEL SECURITY;
ALTER TABLE generation_sources DISABLE ROW LEVEL SECURITY;
ALTER TABLE sections           DISABLE ROW LEVEL SECURITY;
ALTER TABLE preferences        DISABLE ROW LEVEL SECURITY;
ALTER TABLE recommendations    DISABLE ROW LEVEL SECURITY;
ALTER TABLE trusted_domains    DISABLE ROW LEVEL SECURITY;
ALTER TABLE course_progress    DISABLE ROW LEVEL SECURITY;
ALTER TABLE exercises          DISABLE ROW LEVEL SECURITY;
ALTER TABLE exercise_options   DISABLE ROW LEVEL SECURITY;
ALTER TABLE exercise_attempts  DISABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions      DISABLE ROW LEVEL SECURITY;
ALTER TABLE feed_items         DISABLE ROW LEVEL SECURITY;

-- Contrôle : une seule ligne attendue, veille_api
SELECT DISTINCT grantee FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated', 'veille_api');
