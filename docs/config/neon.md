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

La base Neon a été créée avec le schéma complet : aucun des scripts ci-dessous n'y est à passer (le 8 l'a été le 23 décembre 2026). Pour une base plus ancienne (Docker, par exemple), passer ceux qui manquent, dans l'ordre :

1. [`db/maj/A-09-recommandations.sql`](../../db/maj/A-09-recommandations.sql) : tables `preferences` et `recommendations` ;
2. [`db/maj/A-10-favoris.sql`](../../db/maj/A-10-favoris.sql) : tables `subscriptions` et `feed_items` (Mes Favoris) ;
3. [`db/maj/A-10b-favoris-supprimer.sql`](../../db/maj/A-10b-favoris-supprimer.sql) : colonne `feed_items.dismissed` (élément supprimé du fil). Sans effet si la base a déjà passé la nouvelle version du script 2 : il peut être exécuté dans tous les cas.
4. [`db/maj/A-11-mot-de-passe-oublie.sql`](../../db/maj/A-11-mot-de-passe-oublie.sql) : colonne `users.recovery_code_hash` (mot de passe oublié) ;
5. [`db/maj/A-09-langue-et-sites.sql`](../../db/maj/A-09-langue-et-sites.sql) : langue des résumés et des cours, et table `trusted_domains` ;
6. [`db/maj/A-12-A-13-cours.sql`](../../db/maj/A-12-A-13-cours.sql) : progression des cours et exercices ;
7. [`db/maj/A-07-plusieurs-cles.sql`](../../db/maj/A-07-plusieurs-cles.sql) : plusieurs clés LLM par utilisateur, une active au plus. À passer en même temps que la nouvelle version de l'API.
8. [`db/maj/B-15-limites.sql`](../../db/maj/B-15-limites.sql) : compteur de résumés par jour. À passer **avant** la nouvelle version de l'API.

Un script déjà passé échoue sur `relation … already exists` sans rien modifier, grâce à sa transaction.

## Contrôles

- 18 tables, toutes à `neondb_owner` ; 72 lignes dans `trusted_domains` et 2 dans `blocked_domains` au départ.
- `veille_api` n'a que les droits listés à la fin de `db/init/01-schema.sql`.
