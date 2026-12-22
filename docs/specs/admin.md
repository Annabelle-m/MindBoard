# Spec · Espace admin

> Pilote : piste B (page de l'extension), avec une part de piste A (schéma, droits, routes `/admin/*`). Tâche : [B-14](../tasks/B-14-espace-admin.md). Routes : [api.md](../api.md#administration--spec).

## Comportement

Certains comptes sont **administrateurs** (`users.is_admin`). Un admin voit dans la navigation un lien « Administration » qui ouvre une page où il peut :

- consulter des statistiques globales (utilisateurs, cartes, résumés, cours, domaines interdits) ;
- lister les utilisateurs, avec le nombre de cartes et de générations de chacun, sans jamais voir leur contenu ;
- supprimer le compte d'un utilisateur qui n'est pas admin ;
- lister, ajouter et retirer des domaines interdits (`blocked_domains`).

Un utilisateur ordinaire ne voit pas le lien, et l'API lui refuse toutes les routes `/admin/*` : masquer le lien n'est pas la protection, c'est l'API qui décide.

On ne devient pas admin par l'API : aucune route ne modifie `is_admin`, et `veille_api` n'a pas le droit d'écrire cette colonne. Les comptes admin sont créés par le script `npm run create-admins` (dans `api/`), qui se connecte avec le rôle propriétaire et lit les emails et mots de passe dans `.env`.

## Critères d'acceptation

- **CA-1** `GET /me` et la connexion renvoient `is_admin` (booléen) dans l'utilisateur. Une inscription crée toujours un compte non admin.
- **CA-2** Toute route `/admin/*` sans jeton → 401 ; avec le jeton d'un non-admin → 403 `FORBIDDEN`, sans rien lire ni modifier.
- **CA-3** Le statut admin est relu en base à chaque requête : un compte rétrogradé (`is_admin = false`) perd l'accès immédiatement, même avec un jeton encore valide.
- **CA-4** `GET /admin/stats` → nombre d'utilisateurs (dont admins), de cartes, de résumés, de cours et de domaines interdits.
- **CA-5** `GET /admin/users` → tous les utilisateurs, du plus récent au plus ancien, avec `id`, prénom, nom, email, date d'inscription, `is_admin`, `card_count` et `generation_count`. Jamais `password_hash`, ni contenu de carte, ni clé LLM.
- **CA-6** `DELETE /admin/users/:id` d'un non-admin → 204 ; ses données disparaissent en cascade, celles des autres restent.
- **CA-7** `DELETE /admin/users/:id` d'un admin (y compris soi-même) → 403 `ADMIN_PROTECTED` ; identifiant inconnu → 404 ; identifiant non numérique → 400. Rien n'est supprimé.
- **CA-8** `GET /admin/blocked-domains` → les domaines interdits triés par nom, avec leur raison.
- **CA-9** `POST /admin/blocked-domains` avec `domain` et `reason` → 201. Le domaine est mis en minuscules et débarrassé des espaces et d'un `www.` initial. Dès lors, enregistrer une carte de ce domaine ou d'un de ses sous-domaines → 422 `DOMAIN_BLOCKED`.
- **CA-10** Domaine déjà interdit → 409 `DOMAIN_ALREADY_BLOCKED` ; domaine mal formé (`localhost`, `https://x.fr`, vide), raison vide ou de plus de 300 caractères, champ inconnu → 400. Rien n'est ajouté.
- **CA-11** `DELETE /admin/blocked-domains/:domain` → 204 ; domaine absent → 404. Les cartes déjà enregistrées ne sont pas touchées.
- **CA-12** Droits de `veille_api` : `INSERT` sur `users` limité à `first_name`, `last_name`, `email`, `password_hash` (insérer `is_admin` est refusé par PostgreSQL), aucun `UPDATE` sur `is_admin`, `INSERT` et `DELETE` sur `blocked_domains`.
- **CA-13** `npm run create-admins` crée ou met à jour les comptes `ADMIN_1_*` et `ADMIN_2_*` de `.env` avec `is_admin = true` et le mot de passe haché en argon2id. Il refuse un mot de passe absent, de moins de 8 caractères ou laissé à `change-me`. Relancé, il ne crée pas de doublon. `ADMIN_1_*` est obligatoire ; `ADMIN_2_*` est facultatif : s'il est absent ou vide, seul le premier compte est créé ; si un seul des deux champs est renseigné, ou si les deux emails sont identiques, il refuse.
- **CA-14** (extension) Le lien « Administration » n'apparaît dans la navigation que pour un admin ; sur `admin.html`, un non-admin voit « Accès réservé aux administrateurs » et aucune donnée.
- **CA-15** (extension) La page admin affiche les statistiques, le tableau des utilisateurs et la liste des domaines interdits. Supprimer un utilisateur demande une confirmation ; le bouton n'existe pas sur les lignes admin. Ajouter et retirer un domaine met la liste et les statistiques à jour. Les erreurs de l'API sont affichées en texte, jamais en HTML.

## Hors périmètre

Promouvoir ou rétrograder un admin depuis l'interface, modifier le compte d'un autre utilisateur, consulter ses cartes ou ses générations, journal des actions d'admin.
