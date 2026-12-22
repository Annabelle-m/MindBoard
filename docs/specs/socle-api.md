# Spec · Socle de l'API

> Pilote : piste A. Tâches : A-01, A-14 (CA-10 et CA-11). Route : `GET /health` dans [api.md](../api.md). Décision : [D-01](../tasks/lot-0-cadrage.md).

## Comportement

L'API lit sa configuration dans le `.env` de la racine, la valide, puis écoute sur `127.0.0.1`. Elle se connecte à PostgreSQL avec `veille_api`, jamais avec le rôle propriétaire. Toutes ses erreurs ont le même format, sans détail interne, et ses journaux ne contiennent ni secret ni contenu envoyé par l'utilisateur.

## Critères d'acceptation

- **CA-1** Variable obligatoire absente, vide ou invalide → l'API s'arrête tout de suite avec un code de sortie non nul. Le message nomme toutes les variables en cause, sans afficher leur valeur.
- **CA-2** `GET /health` avec une base joignable → 200 `{ "status": "ok" }`. La connexion utilise `veille_api`.
- **CA-3** `GET /health` avec une base injoignable → 503 `DATABASE_UNAVAILABLE`.
- **CA-4** Route inconnue ou URL mal formée → erreur au format unique (404 `NOT_FOUND` ou 400 `VALIDATION_ERROR`).
- **CA-5** Corps de plus de 512 Ko → 413 `PAYLOAD_TOO_LARGE`. JSON mal formé ou type de contenu non pris en charge → 400 `VALIDATION_ERROR`.
- **CA-6** Erreur inattendue, par exemple un refus de PostgreSQL → 500 `INTERNAL_ERROR` avec un message générique : ni SQL, ni nom de contrainte, ni trace.
- **CA-7** Les journaux ne contiennent ni l'en-tête `Authorization`, ni le corps des requêtes, ni les valeurs que PostgreSQL recopie dans le champ `detail` de ses erreurs.
- **CA-8** Les tests tournent sur `POSTGRES_TEST_DB` avec `veille_api`. Le rôle propriétaire vide la base avant chaque fichier de tests, en gardant `blocked_domains`. Si la base de test est aussi la base de développement, le vidage est refusé.
- **CA-9** Si PostgreSQL coupe les connexions (conteneur recréé), l'API reste en marche et répond de nouveau dès que la base revient.
- **CA-10** Sur Vercel, une seule fonction (`api/api/index.ts`) reçoit toutes les routes, avec leur chemin, leur méthode et leur corps d'origine. Les réponses sont les mêmes qu'avec `npm start`.
- **CA-11** `POSTGRES_SSL_CA=system` → connexion chiffrée et certificat du serveur vérifié avec les autorités fournies par Node, sans fichier. Un chemin de fichier reste accepté ; vide, pas de SSL (Docker local).
