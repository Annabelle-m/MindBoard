# API hébergée sur Render

L'API (`api/`) tourne sur Render, offre gratuite. La base reste sur Supabase ([supabase.md](supabase.md)). La configuration du service est décrite dans [`render.yaml`](../../render.yaml) ; les secrets sont saisis dans le tableau de bord Render et ne sont jamais versionnés.

Ce que le dépôt prévoit pour l'hébergement :

- l'API écoute sur `API_HOST` (`0.0.0.0` sur Render, `127.0.0.1` par défaut en local) et sur le port `PORT` fourni par Render (prioritaire sur `API_PORT`) ;
- le certificat racine de Supabase est un **fichier secret** Render, lu à `/etc/secrets/supabase-ca.crt` par `POSTGRES_SSL_CA` ;
- construction : `npm ci --include=dev` (le serveur est lancé par `tsx`), démarrage : `npm start`, contrôle de santé : `/health`.

## Créer le service (une fois)

1. Sur [render.com](https://render.com), créer un compte avec **GitHub** et autoriser l'accès au dépôt `Annabelle-m/MindBoard` (ou à tous les dépôts).
2. **New > Blueprint**, choisir le dépôt `MindBoard`, branche `main`. Render lit `render.yaml` et propose le service `mindboard-api` (Free, Frankfurt).
3. Render demande les variables marquées `sync: false`. Les recopier depuis le `.env` local :

   | Variable | Valeur |
   | --- | --- |
   | `POSTGRES_HOST` | `aws-N-eu-west-3.pooler.supabase.com` (Session pooler) |
   | `API_DB_USER` | `veille_api.<ref>` |
   | `API_DB_PASSWORD` | mot de passe de `veille_api` |
   | `JWT_SECRET` | le même que dans le `.env` |
   | `LLM_KEY_ENCRYPTION_KEY` | la même que dans le `.env` (sinon les clés LLM déjà enregistrées sont illisibles) |
   | `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY` | les clés du `.env` ; une clé laissée vide retire ce fournisseur du relais |

   Les autres variables (`API_HOST`, `POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_SSL_CA`, adresses et modèles LLM) sont déjà remplies par `render.yaml`. `POSTGRES_USER`, `POSTGRES_PASSWORD` et les comptes admin ne servent pas à l'API : ne pas les ajouter.
4. **Apply**. Le premier déploiement échoue tant que le certificat manque, c'est normal.
5. Ouvrir le service `mindboard-api` > **Environment** > **Secret Files** > **Add Secret File** : nom `supabase-ca.crt`, contenu : coller le texte du certificat téléchargé depuis Supabase (fichier `prod-ca-2021.crt`, ouvert dans un éditeur de texte, de `-----BEGIN CERTIFICATE-----` à `-----END CERTIFICATE-----`). **Save Changes**.
6. **Manual Deploy > Deploy latest commit**. Le journal (**Logs**) doit afficher `Server listening at http://0.0.0.0:10000` puis le déploiement passe à **Live**.
7. Relever l'URL en haut de la page (`https://mindboard-api-xxxx.onrender.com`) et vérifier `https://<URL>/health` dans un navigateur : `{"status":"ok"}` attendu.

## Fonctionnement

- Chaque fusion dans `main` redéploie l'API (`autoDeploy`).
- L'offre gratuite met le service en veille après 15 minutes sans requête : la requête suivante attend son réveil (jusqu'à une minute). Avant une démonstration, ouvrir `/health` pour le réveiller.
- Modifier une variable dans **Environment** redémarre le service.

## Erreurs rencontrées

| Symptôme | Cause | Correction |
| --- | --- | --- |
| `Configuration invalide … POSTGRES_SSL_CA (fichier illisible)` dans les Logs | Fichier secret absent ou mal nommé | Secret File nommé exactement `supabase-ca.crt`, puis redéployer |
| `Configuration invalide … <VARIABLE>` | Variable absente ou incorrecte | La saisir dans **Environment** |
| `/health` renvoie `DATABASE_UNAVAILABLE` | Connexion à Supabase refusée | Voir les erreurs de [supabase.md](supabase.md) (utilisateur `veille_api.<ref>`, hôte du pooler) |
| Déploiement bloqué sur le contrôle de santé | Base injoignable : `/health` répond 503 | Même correction que ci-dessus |
