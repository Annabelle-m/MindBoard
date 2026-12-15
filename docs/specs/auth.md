# Spec · Authentification

> Pilote : piste A. Tâches : A-02 (API), B-02 (extension). Routes : [api.md](../api.md). Décision : [D-03](../tasks/lot-0-cadrage.md).

## Comportement

L'utilisateur crée un compte (prénom, nom, email, mot de passe) puis se connecte. L'API renvoie un jeton JWT valable 2 heures, que l'extension conserve dans `chrome.storage.local` et envoie à chaque requête. La déconnexion supprime le jeton côté extension. Mot de passe haché en argon2id. Le compte se modifie (informations et mot de passe) et se supprime avec son mot de passe, qui prouve que c'est bien son propriétaire.

## Critères d'acceptation

- **CA-1** Une inscription valide renvoie 201 et l'utilisateur sans `password_hash` ; l'email est enregistré en minuscules.
- **CA-2** Inscription avec un email déjà utilisé, même avec une autre casse (`Ana@x.fr` puis `ana@x.fr`) → 409 `EMAIL_TAKEN` ; un seul utilisateur en base.
- **CA-3** Inscription invalide (email mal formé, mot de passe de moins de 8 caractères, prénom vide, champ inconnu) → 400 avec le champ en cause dans `details` ; aucune ligne créée.
- **CA-4** Le mot de passe est stocké haché (argon2id) : la colonne `password_hash` ne contient jamais le mot de passe en clair.
- **CA-5** Connexion correcte → 200 avec `token`, `expires_at` (2 h plus tard) et l'utilisateur.
- **CA-6** Email inconnu et mauvais mot de passe → même réponse 401 `UNAUTHORIZED` (même code, même message).
- **CA-7** Route protégée sans jeton, avec un jeton mal signé ou avec un jeton expiré → 401.
- **CA-8** `GET /me` avec un jeton valide → l'utilisateur du jeton.
- **CA-12** Jeton valide d'un compte qui n'existe plus (base recréée, par exemple) → 401.
- **CA-13** `JWT_SECRET` absent ou de moins de 32 caractères → l'API refuse de démarrer.
- **CA-14** `PATCH /me` avec `first_name` et/ou `last_name` → 200 avec l'utilisateur modifié (espaces retirés), sans mot de passe demandé. Les champs absents ne changent pas.
- **CA-15** Changer l'`email` exige `current_password`. Avec le bon mot de passe → 200, email en minuscules ; la connexion marche avec le nouvel email, plus avec l'ancien.
- **CA-16** `current_password` faux → 403 `WRONG_PASSWORD` ; absent alors qu'il est exigé → 400. Dans les deux cas, rien n'est modifié.
- **CA-17** Email déjà utilisé par un autre compte, même avec une autre casse → 409 `EMAIL_TAKEN`, rien n'est modifié. Renvoyer son propre email → 200.
- **CA-18** `new_password` (8 à 128 caractères) exige `current_password`. Il est enregistré haché en argon2id : la connexion marche avec le nouveau mot de passe, plus avec l'ancien.
- **CA-19** Corps vide, champ inconnu (`id`, `password_hash`, `created_at`…), email mal formé, nom vide, `new_password` trop court → 400 avec le champ en cause, rien n'est modifié.
- **CA-20** `PATCH /me` ne modifie que l'utilisateur du jeton : il n'existe aucun paramètre d'identifiant, et les autres comptes restent identiques. `password_hash` n'est jamais renvoyé.
- **CA-21** `DELETE /me` avec le bon `password` → 204. Le compte, ses cartes, catégories, résumés et cours (avec leurs sources et sections) et sa clé LLM disparaissent ; les données des autres utilisateurs restent. Le jeton ne fonctionne plus (401) et la connexion échoue (401).
- **CA-22** `DELETE /me` avec un mot de passe faux → 403 `WRONG_PASSWORD`, absent → 400. Rien n'est supprimé.
- **CA-23** Droits de `veille_api` : `UPDATE` limité aux colonnes `first_name`, `last_name`, `email` et `password_hash`, et `DELETE` sur `users`. Modifier `id` ou `created_at` est refusé par PostgreSQL (recette R-01).
- **CA-9** (extension) Sans jeton, le popup affiche les formulaires de connexion et d'inscription ; après une connexion réussie, il affiche les actions de la page.
- **CA-24** (extension) « Déconnexion » mène toujours à un écran de connexion : dans le popup, aux formulaires, sans message resté de l'écran précédent ; depuis une page (accueil, bibliothèque, whiteboard…), à la page `login.html`, qui permet de se connecter ou de créer un compte. Une fois connecté, cette page ouvre l'accueil.
- **CA-10** (extension) Une réponse 401 sur n'importe quelle route efface le jeton et ramène à l'écran de connexion.
- **CA-11** (extension) Messages clairs pour 400 (champ en cause), 401 (« Email ou mot de passe incorrect ») et 409 (« Un compte existe déjà avec cet email »).

## Hors périmètre

Mot de passe oublié et révocation des jetons. Changer son mot de passe ne déconnecte pas les jetons déjà émis : ils restent valables jusqu'à leur expiration, 2 heures au plus (limite assumée à l'oral).
