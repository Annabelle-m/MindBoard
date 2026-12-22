# Base commune sur Supabase

> Ancienne configuration, remplacée par [Neon](neon.md) et [Vercel](vercel.md).

Chaque membre lance son API en local, connectée à une même base PostgreSQL hébergée sur Supabase, à la place du conteneur Docker. Les tests automatisés restent sur la base Docker locale.

## Créer la base (une fois)

1. Sur supabase.com, créer un projet (offre Free, région West EU Paris) et noter le mot de passe de base.
2. **Connect > Direct > Session pooler** : relever l'hôte (`aws-N-eu-west-3.pooler.supabase.com`) et la *project ref* (ce qui suit `postgres.` dans l'URI). L'adresse directe n'est joignable qu'en IPv6 sur l'offre gratuite.
3. Dans le **SQL Editor**, exécuter dans l'ordre :
   1. [`db/supabase/00-avant-schema.sql`](../../db/supabase/00-avant-schema.sql), après y avoir mis le mot de passe de `veille_api` ;
   2. [`db/init/01-schema.sql`](../../db/init/01-schema.sql) ;
   3. [`db/init/02-seed.sql`](../../db/init/02-seed.sql) ;
   4. [`db/supabase/03-apres-schema.sql`](../../db/supabase/03-apres-schema.sql). Sa dernière requête doit renvoyer `veille_api` seul.
4. Télécharger le certificat racine : **Project Settings > Database > SSL Configuration**.
5. Remplir le `.env` (ci-dessous), puis `cd api && npm run create-admins`.

## Mettre à jour une base déjà créée

Une base créée avant une évolution du schéma n'a pas ses nouvelles tables. Dans le **SQL Editor**, exécuter, sans perte de données, chaque script manquant **une seule fois**, dans l'ordre :

1. [`db/maj/A-09-recommandations.sql`](../../db/maj/A-09-recommandations.sql) : tables `preferences` et `recommendations` ;
2. [`db/maj/A-10-favoris.sql`](../../db/maj/A-10-favoris.sql) : tables `subscriptions` et `feed_items` (Mes Favoris) ;
3. [`db/maj/A-10b-favoris-supprimer.sql`](../../db/maj/A-10b-favoris-supprimer.sql) : colonne `feed_items.dismissed` (élément supprimé du fil). Sans effet si la base a déjà passé la nouvelle version du script 2 : il peut être exécuté dans tous les cas.
4. [`db/maj/A-11-mot-de-passe-oublie.sql`](../../db/maj/A-11-mot-de-passe-oublie.sql) : colonne `users.recovery_code_hash` (mot de passe oublié) ;
5. [`db/maj/A-09-langue-et-sites.sql`](../../db/maj/A-09-langue-et-sites.sql) : langue des résumés et des cours, et table `trusted_domains` ;
6. [`db/maj/A-12-A-13-cours.sql`](../../db/maj/A-12-A-13-cours.sql) : progression des cours et exercices ;
7. [`db/maj/A-07-plusieurs-cles.sql`](../../db/maj/A-07-plusieurs-cles.sql) : plusieurs clés LLM par utilisateur, une active au plus. À passer en même temps que la nouvelle version de l'API.

Puis rejouer [`db/supabase/03-apres-schema.sql`](../../db/supabase/03-apres-schema.sql) : il couvre aussi ces tables et peut être rejoué. Un script déjà passé échoue sur `relation … already exists` sans rien modifier, grâce à sa transaction.

## Le `.env`

```
POSTGRES_HOST=aws-N-eu-west-3.pooler.supabase.com
POSTGRES_PORT=5432
POSTGRES_DB=postgres
API_DB_USER=veille_api.<ref>
API_DB_PASSWORD=<mot de passe de veille_api>
POSTGRES_USER=postgres.<ref>
POSTGRES_PASSWORD=<mot de passe de base du projet>
POSTGRES_SSL_CA=<chemin du certificat, avec des />
```

- Les deux membres utilisent les mêmes `JWT_SECRET` et `LLM_KEY_ENCRYPTION_KEY`. Sinon, les clés LLM chiffrées par une API sont illisibles pour l'autre.
- Le `.env` n'est lu qu'au démarrage : relancer `npm run dev` après chaque modification.

## Erreurs rencontrées

| Message dans le journal de l'API | Cause | Correction |
| --- | --- | --- |
| `(ENOIDENTIFIER) no tenant identifier provided` | `API_DB_USER` sans le suffixe `.<ref>` | `API_DB_USER=veille_api.<ref>` |
| `new row violates row-level security policy` | RLS activée par Supabase sur les tables | `db/supabase/03-apres-schema.sql` |
| `Tenant or user not found` | Hôte du pooler ou *ref* incorrects | Recopier l'URI du Session pooler |
| `unable to verify the first certificate` | `POSTGRES_SSL_CA` ne pointe pas vers le certificat du projet | Retélécharger le certificat |
