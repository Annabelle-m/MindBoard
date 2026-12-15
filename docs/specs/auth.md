# Spec · Authentification

> Pilote : piste A. Tâches : A-02 (API), B-02 (extension). Routes : [api.md](../api.md). Décision : [D-03](../tasks/lot-0-cadrage.md).

## Comportement

L'utilisateur crée un compte (prénom, nom, email, mot de passe) puis se connecte. L'API renvoie un jeton JWT valable 2 heures, que l'extension conserve dans `chrome.storage.local` et envoie à chaque requête. La déconnexion supprime le jeton côté extension. Mot de passe haché en argon2id.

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
- **CA-9** (extension) Sans jeton, le popup affiche les formulaires de connexion et d'inscription ; après une connexion réussie, il affiche les actions de la page.
- **CA-10** (extension) Une réponse 401 sur n'importe quelle route efface le jeton et ramène à l'écran de connexion.
- **CA-11** (extension) Messages clairs pour 400 (champ en cause), 401 (« Email ou mot de passe incorrect ») et 409 (« Un compte existe déjà avec cet email »).

## Hors périmètre

Mot de passe oublié, modification et suppression du compte, révocation des jetons (limite assumée à l'oral).
