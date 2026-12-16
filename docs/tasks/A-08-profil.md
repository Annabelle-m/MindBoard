---
statut: en cours       # à faire | en cours | terminée
backlog: A-08
responsable: Annabelle (piste A)
branche: A-08-profil
---

# A-08 - Modifier et supprimer son compte

## Objectif

Un utilisateur peut corriger ses informations, changer son mot de passe et supprimer son compte avec toutes ses données. Débloque B-13 (page Mon profil).

## Dépendances

A-02 (authentification) : fusionnée. Contrat : [api.md](../api.md), routes `PATCH /me` et `DELETE /me`.

## Spécification liée

[auth.md](../specs/auth.md), CA-14 à CA-23.

## Tests écrits avant le développement

| Critère | Test | État |
| --- | --- | --- |
| CA-14 à CA-22 | `api/test/profile.test.ts` (34 tests) | passe |
| CA-23 | `scripts/recette/02-droits-api.sql` | passe |

## À faire par chaque membre après la fusion

La base existante garde ses anciens droits : sans cette étape, `PATCH /me` et `DELETE /me` répondent 500 (« permission denied for table users »). Soit recréer la base avec `docker compose down -v` puis `docker compose up -d` (**efface les données**), soit garder ses données, depuis la racine du dépôt :

```bash
set -a; . ./.env; set +a
for base in "$POSTGRES_DB" "$POSTGRES_TEST_DB"; do
  docker compose exec -T db psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$base" <<'SQL'
GRANT DELETE ON users TO veille_api;
GRANT UPDATE (first_name, last_name, email, password_hash) ON users TO veille_api;
SQL
done
```

Déjà fait chez Annabelle.

## Notes et décisions

- **Le mot de passe actuel est exigé** pour changer l'email, changer le mot de passe et supprimer le compte : un jeton volé (valable 2 heures) ne suffit pas pour prendre ou détruire un compte. Changer seulement son nom ne le demande pas.
- **403 `WRONG_PASSWORD` et non 401** : l'extension efface son jeton à chaque 401 (CA-10). Un mot de passe faux déconnecterait l'utilisateur.
- **Droits au plus juste** : `UPDATE` sur 4 colonnes seulement, pour que `id` et `created_at` restent figés même si l'API se trompait. `DELETE` sur `users` ; les tables filles se vident par cascade, sans droit `DELETE` supplémentaire.
- **Suppression en un seul `DELETE`** : PostgreSQL supprime le compte et tout ce qui en dépend dans la même instruction, donc tout ou rien. Un test compte les lignes de 7 tables avant et après, avec un second utilisateur qui reste intact.
- **Aucun identifiant dans l'URL** : `/me` ne concerne que le compte du jeton, un utilisateur ne peut pas en viser un autre.
- **Sessions** : depuis le 16 décembre, changer son mot de passe refuse les jetons déjà émis ([auth](../specs/auth.md), CA-37).
- **Limite connue** : pas de limitation du nombre d'essais de mot de passe, comme pour la connexion.
- **`GET /me` déplacé** dans `src/profile.ts` avec les deux nouvelles routes.
- **Tests existants** : aucun changé. La recette SQL des droits a changé, car elle exigeait qu'un `UPDATE users` soit refusé : elle vérifie maintenant que les 4 colonnes sont modifiables et que `created_at` ne l'est pas.

## Reste à faire / validations à reprendre

- [ ] Relecture par l'autre membre (chaque membre applique ensuite les `GRANT` ci-dessus).
- [ ] À la fusion, avec l'accord du binôme : mettre à jour `docs/CURRENTS.md`.

## Preuves de recette

Contrôle du 15 décembre 2026, PostgreSQL 17 (Docker 29) :

- `npm test` : 276 tests passent, sous macOS avec Node 26 et sous Linux avec Node 22 ; `npm run typecheck` sans erreur.
- Tests éprouvés : sans l'exigence du mot de passe actuel, sans sa vérification à la suppression, ou avec une requête SQL qui touche tous les comptes, au moins un test échoue à chaque fois.
- `bash scripts/recette/recette-bdd.sh` : `UPDATE` des 4 colonnes et `DELETE` acceptés ; `UPDATE users SET created_at` et `UPDATE users SET id = DEFAULT` refusés (« permission denied for table users »).
- Base neuve créée par `db/init/` : `DELETE` sur `users`, `UPDATE` limité à `email`, `first_name`, `last_name` et `password_hash`, dans les deux bases.
