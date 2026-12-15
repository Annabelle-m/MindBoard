#!/bin/bash
# Crée la base de test de l'API (A-01), avec le même schéma et les mêmes droits
# que la base de développement. Les tests ne touchent jamais à POSTGRES_DB.
set -euo pipefail

TEST_DB="${POSTGRES_TEST_DB:-mindboard_test}"
INIT_DIR="$(dirname "$0")"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
     -v test_db="$TEST_DB" <<'SQL'
CREATE DATABASE :"test_db";
REVOKE ALL ON DATABASE :"test_db" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"test_db" TO veille_api;
SQL

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$TEST_DB" <<'SQL'
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO veille_api;
SQL

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$TEST_DB" -f "$INIT_DIR/01-schema.sql"
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$TEST_DB" -f "$INIT_DIR/02-seed.sql"
