-- A-10 (retours de Tom) : un élément supprimé du fil reste caché. À exécuter une fois, avec le rôle propriétaire
-- (sur Supabase : SQL Editor), après db/maj/A-10-favoris.sql. Sans effet si la colonne existe déjà. Aucune donnée n'est effacée.
-- docker compose exec -T db psql -U mindboard_owner -d mindboard -v ON_ERROR_STOP=1 < db/maj/A-10b-favoris-supprimer.sql

BEGIN;

-- Supprimé du fil par l'utilisateur : gardé caché, pour qu'un rafraîchissement ne le ramène pas
ALTER TABLE feed_items ADD COLUMN IF NOT EXISTS dismissed boolean NOT NULL DEFAULT false;
GRANT UPDATE (dismissed) ON feed_items TO veille_api;

COMMIT;
