# Spec · Catégories

> Pilote : piste A. Tâches : A-04 (API), B-07 (extension). Routes : [api.md](../api.md). Schéma : table `categories`.

## Comportement

Chaque utilisateur crée ses catégories (nom et couleur) pour ranger ses cartes. Une carte a au plus une catégorie. Supprimer une catégorie déclasse ses cartes sans les supprimer.

## Critères d'acceptation

- **CA-1** Création valide → 201 ; sans couleur, `#6b7280` ; une couleur `#3366CC` est enregistrée `#3366cc`.
- **CA-2** Nom déjà pris par le même utilisateur → 409 `CATEGORY_EXISTS` ; un autre utilisateur peut utiliser ce nom.
- **CA-3** Nom vide ou de plus de 50 caractères, couleur hors format `#rrggbb` → 400.
- **CA-4** `GET /categories` renvoie les catégories de l'utilisateur triées par nom, avec `card_count` exact.
- **CA-5** Renommer ou recolorer → 200 ; renommer vers un nom déjà pris → 409.
- **CA-6** Supprimer → 204 ; ses cartes existent toujours, avec `category_id` à `null`.
- **CA-7** Lire, modifier ou supprimer la catégorie d'un autre utilisateur → 404, et rien ne change.
- **CA-8** (extension) Créer, renommer, recolorer et supprimer une catégorie depuis le whiteboard ; ranger une carte ; filtrer le whiteboard par catégorie ou « non rangées ».
