#!/bin/bash
# Rejoue la recette de la base (R-01) sur le conteneur lancé par docker compose.
# Usage, depuis la racine du dépôt : bash scripts/recette/recette-bdd.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
set -a; . ./.env; set +a

DIR=scripts/recette
proprietaire() { docker compose exec -T db psql -X -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" "$@"; }
api() { docker compose exec -T -e PGPASSWORD="$API_DB_PASSWORD" db \
          psql -X -q -h localhost -U veille_api -d "$POSTGRES_DB" "$@"; }

echo "== 1. Contraintes (rôle propriétaire) =="
proprietaire < "$DIR/01-contraintes.sql"

echo "== 2. Droits du compte de l'API (veille_api) =="
api < "$DIR/02-droits-api.sql" 2>&1

echo "== 3. Transaction annulée (veille_api) =="
api < "$DIR/03-transaction.sql" 2>&1
proprietaire -c "DELETE FROM users WHERE email = 'recette.transaction@exemple.fr';"
