# Spec · Authentification

> Pilote : piste A. Tâches : A-02 (API), B-02 (extension). Routes : [api.md](../api.md). Décision : [D-03](../tasks/lot-0-cadrage.md).

## Comportement

L'utilisateur crée un compte (prénom, nom, email, mot de passe) puis se connecte. L'API renvoie un jeton JWT valable 2 heures, que l'extension conserve dans `chrome.storage.local` et envoie à chaque requête. La déconnexion supprime le jeton côté extension. Mot de passe haché en argon2id. Le compte se modifie (informations et mot de passe) et se supprime avec son mot de passe, qui prouve que c'est bien son propriétaire.

## Critères d'acceptation

- **CA-1** Une inscription valide renvoie 201, l'utilisateur sans `password_hash` et son code de récupération (CA-25) ; l'email est enregistré en minuscules.
- **CA-2** Inscription avec un email déjà utilisé, même avec une autre casse (`Ana@x.fr` puis `ana@x.fr`) → 409 `EMAIL_TAKEN` ; un seul utilisateur en base.
- **CA-3** Inscription invalide (email mal formé, mot de passe de moins de 8 caractères, prénom vide, champ inconnu) → 400 avec le champ en cause dans `details` ; aucune ligne créée.
- **CA-4** Le mot de passe est stocké haché (argon2id) : la colonne `password_hash` ne contient jamais le mot de passe en clair.
- **CA-5** Connexion correcte → 200 avec `token`, `expires_at` (30 jours plus tard) et l'utilisateur.
- **CA-6** Email inconnu et mauvais mot de passe → même réponse 401 `UNAUTHORIZED` (même code, même message).
- **CA-7** Route protégée sans jeton, avec un jeton mal signé ou avec un jeton expiré → 401.
- **CA-36** Rester connecté (demande d'Annabelle, 16 décembre) : la session dure 30 jours et se prolonge à l'usage. Un jeton émis depuis plus de 24 h est remplacé à la requête suivante : le nouveau arrive dans l'en-tête `X-Session-Token`. Il faut se reconnecter seulement après 30 jours sans utiliser MindBoard.
- **CA-37** Changer ou réinitialiser son mot de passe ferme toutes les sessions : les jetons déjà émis → 401. L'appareil qui change le mot de passe depuis le profil reste connecté, avec un nouveau jeton. Le jeton porte pour cela une marque du mot de passe en cours, sans table de sessions.
- **CA-38** (extension) Le nouveau jeton remplace l'ancien sans recharger les pages ouvertes. Il est ignoré si l'utilisateur s'est déconnecté entre-temps.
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
- **CA-24** (extension) « Déconnexion » mène toujours à un écran de connexion : dans le popup, aux formulaires, sans message resté de l'écran précédent ; depuis une page (accueil, bibliothèque, whiteboard…), à la page `login.html`, qui permet de se connecter ou de créer un compte. Une fois connecté, cette page ouvre l'accueil. Une page déjà ouverte suit aussi vers `login.html` quand la déconnexion vient du popup, d'un autre onglet ou d'une session refusée, sauf les paramètres, utilisables sans session.
- **CA-10** (extension) Une réponse 401 sur n'importe quelle route efface le jeton et ramène à l'écran de connexion.
- **CA-11** (extension) Messages clairs pour 400 (champ en cause), 401 (« Email ou mot de passe incorrect ») et 409 (« Un compte existe déjà avec cet email »).

## Nombre de comptes (B-15)

- **CA-39** Quand la base compte déjà `MAX_USERS` comptes (50 par défaut), l'inscription → 403 `REGISTRATION_CLOSED`, rien n'est écrit ; les comptes existants se connectent toujours. Supprimer un compte libère une place. Deux inscriptions exactement simultanées peuvent dépasser la limite d'une place (accepté).

## Mot de passe oublié

> Tâche A-11, ajoutée le 16 décembre à la demande de Tom. Aucun service d'e-mail : la preuve d'identité est un **code de récupération**, donné à l'utilisateur à l'inscription, comme les codes de secours d'un compte à double authentification.

Le code compte 16 caractères (alphabet Crockford sans `I`, `L`, `O`, `U`, soit 80 bits d'aléa), affiché par groupes de 4 : `K7QF-2M9X-HD4R-8WZN`. Il n'est montré qu'une fois ; la base n'en garde que le hash argon2id, comme pour le mot de passe. Il sert une seule fois : après une réinitialisation, un nouveau code le remplace et est affiché à son tour.

- **CA-25** L'inscription renvoie `recovery_code` au format `XXXX-XXXX-XXXX-XXXX`. La base contient seulement son hash argon2id, jamais le code en clair. `User.has_recovery_code` vaut `true`.
- **CA-26** `POST /auth/reset-password` avec le bon email et le bon code (casse, espaces et tirets ignorés) → 200 avec un nouveau code. La connexion marche avec le nouveau mot de passe, plus avec l'ancien.
- **CA-27** Le code utilisé ne fonctionne plus (401) ; le nouveau code fonctionne. Deux réinitialisations simultanées avec le même code : une seule réussit.
- **CA-28** Email inconnu, compte sans code ou mauvais code → même réponse 401 `INVALID_RECOVERY_CODE` (même code, même message) ; aucun compte n'est modifié.
- **CA-29** Corps invalide (email mal formé, code de mauvaise longueur ou avec un caractère hors alphabet, `new_password` trop court, champ inconnu) → 400 avec le champ en cause ; rien n'est modifié.
- **CA-30** `POST /me/recovery-code` avec le bon `password` → 201 avec un nouveau code ; l'ancien ne fonctionne plus. Mot de passe faux → 403 `WRONG_PASSWORD`, absent → 400, et l'ancien code reste valable.
- **CA-31** Le hash du code n'est jamais renvoyé par l'API (`/me`, `/auth/login`, `/admin/users`).
- **CA-32** (extension) Le formulaire de connexion propose « Mot de passe oublié ? », qui ouvre un formulaire email + code + nouveau mot de passe. En cas de succès, le nouveau code est affiché, puis l'utilisateur est connecté.
- **CA-33** (extension) Après une inscription, le code est affiché avec un bouton pour le copier, et l'utilisateur n'est connecté qu'après avoir confirmé l'avoir noté.
- **CA-34** (extension) Le profil indique si le compte a un code et permet d'en générer un nouveau avec son mot de passe ; le code est alors affiché une fois.
- **CA-35** (extension) Messages clairs : 401 → « Email ou code de récupération incorrect ».

Limite assumée : sans limitation du nombre d'essais, la sécurité repose sur les 80 bits d'aléa du code et sur la lenteur d'argon2. Un code perdu sans être connecté ne peut plus être remplacé : il faut alors l'aide d'un admin (hors périmètre).

## Hors périmètre

Envoi d'e-mails et révocation des jetons. Changer son mot de passe ne déconnecte pas les jetons déjà émis : ils restent valables jusqu'à leur expiration, 2 heures au plus (limite assumée à l'oral).
