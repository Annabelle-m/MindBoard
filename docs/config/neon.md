# Base de production sur Neon

La base de production est sur Neon (Francfort), base `neondb`. Les tests automatisés restent sur la base Docker locale, jamais sur Neon.

| Rôle | Usage |
| --- | --- |
| `neondb_owner` | Propriétaire des tables : schéma et `npm run create-admins`. Jamais utilisé par l'API |
| `veille_api` | Utilisé par l'API : droits limités, propriétaire d'aucune table |

## Le `.env` pour travailler sur Neon

```
POSTGRES_HOST=<ep-….neon.tech, bouton Connect de Neon>
POSTGRES_PORT=5432
POSTGRES_DB=neondb
POSTGRES_USER=neondb_owner
POSTGRES_PASSWORD=<mot de passe de neondb_owner>
API_DB_USER=veille_api
API_DB_PASSWORD=<mot de passe de veille_api>
POSTGRES_SSL_CA=system
```

Le mot de passe se copie depuis **Connect**, seul : dans l'URL, le `@` qui le suit n'en fait pas partie.

## Faire évoluer le schéma

Exécuter le script de `db/maj/` concerné dans le **SQL Editor**, avec `neondb_owner`, une seule fois.

## Contrôles

- 17 tables, toutes à `neondb_owner` ; 72 lignes dans `trusted_domains` et 2 dans `blocked_domains` au départ.
- `veille_api` n'a que les droits listés à la fin de `db/init/01-schema.sql`.
