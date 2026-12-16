-- A-11 : ajoute le code de récupération (mot de passe oublié) à une base déjà créée, sans toucher aux données existantes.
-- À exécuter une fois, avec le rôle propriétaire (sur Supabase : SQL Editor). Aucune nouvelle table : 03-apres-schema.sql n'est pas à rejouer.
-- Une base créée depuis db/init/ contient déjà cette colonne.
-- docker compose exec -T db psql -U mindboard_owner -d mindboard -v ON_ERROR_STOP=1 < db/maj/A-11-mot-de-passe-oublie.sql

BEGIN;

-- Hash argon2id du code de récupération. NULL : aucun code généré (comptes existants, jusqu'à ce qu'ils en créent un depuis le profil)
ALTER TABLE users ADD COLUMN recovery_code_hash text;
ALTER TABLE users ADD CONSTRAINT users_recovery_code_hash_nonempty CHECK (recovery_code_hash <> '');

GRANT INSERT (recovery_code_hash), UPDATE (recovery_code_hash) ON users TO veille_api;

COMMIT;
