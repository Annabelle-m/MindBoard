# API hébergée sur Vercel

L'API (`api/`) tourne sur Vercel, offre Hobby (gratuite, usage personnel). La base est sur Neon ([neon.md](neon.md)). L'extension ne va pas sur Vercel : elle s'installe dans le navigateur.

- Projet Vercel : `mindboard-api`, relié au dépôt GitHub, dossier racine `api`.
- [`api/vercel.json`](../../api/vercel.json) envoie toutes les routes à une seule fonction, [`api/api/index.ts`](../../api/api/index.ts), qui les confie à Fastify. En local, `npm run dev` lance toujours `src/server.ts`.
- La fonction tourne à Francfort (`fra1`), comme la base.
- `api/public/` est le seul dossier servi tel quel : ne rien y mettre de privé.

## Variables

À saisir dans **Settings > Environment Variables**, pour **Production** et **Preview**. Une variable modifiée n'est prise en compte qu'au déploiement suivant.

| Variable | Valeur | Secret |
| --- | --- | --- |
| `POSTGRES_HOST` | hôte Neon **avec `-pooler`** (`ep-…-pooler.….neon.tech`) | non |
| `POSTGRES_PORT`, `POSTGRES_DB` | `5432`, `neondb` | non |
| `POSTGRES_SSL_CA` | `system` | non |
| `API_DB_USER` | `veille_api` | non |
| `*_BASE_URL`, `*_MODEL` | comme dans `.env.example` | non |
| `MAX_USERS`, `MAX_DAILY_GENERATIONS` | facultatives : 50 comptes, 10 résumés et cours par compte et par jour | non |
| `API_DB_PASSWORD` | mot de passe de `veille_api` | **oui** |
| `JWT_SECRET` | comme dans le `.env` | **oui** |
| `LLM_KEY_ENCRYPTION_KEY` | comme dans le `.env`, sinon les clés LLM déjà enregistrées sont illisibles | **oui** |
| `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY` | facultatives : une clé absente retire ce fournisseur du relais | **oui** |

Ne jamais y mettre `POSTGRES_USER`, `POSTGRES_PASSWORD` ni `ADMIN_*` : l'API n'utilise pas le rôle propriétaire.

## Déployer

- Un push sur une branche crée un déploiement d'essai (Preview), relié à la **même base Neon** que la production.
- Une fusion dans `main` met à jour la production. Le tout premier déploiement du projet est allé en production, même depuis une branche.
- Contrôle : `https://<adresse>/health` renvoie `{"status":"ok"}`.

## Erreurs possibles

| Symptôme | Cause | Correction |
| --- | --- | --- |
| Erreur 500 partout, `Configuration invalide … <VARIABLE>` dans les Logs | Variable absente ou incorrecte | La corriger, puis redéployer |
| `/health` renvoie `DATABASE_UNAVAILABLE` | Neon refuse la connexion | Vérifier l'hôte et le mot de passe de `veille_api` |
