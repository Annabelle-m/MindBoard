#!/bin/bash
# Crée le rôle de l'API. Exécuté par le rôle propriétaire (POSTGRES_USER),
# une seule fois, à l'initialisation d'un volume vide.
set -euo pipefail

psql -v ON_ERROR_STOP=1 \
     --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
     -v api_password="$API_DB_PASSWORD" \
     -v db_name="$POSTGRES_DB" <<'SQL'
-- veille_api se connecte, mais ne possède rien et ne peut rien créer
CREATE ROLE veille_api LOGIN PASSWORD :'api_password'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;

-- Seuls les rôles explicitement autorisés se connectent à la base
REVOKE ALL ON DATABASE :"db_name" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db_name" TO veille_api;

-- Aucun rôle autre que le propriétaire ne crée d'objet dans le schéma public
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO veille_api;
SQL
