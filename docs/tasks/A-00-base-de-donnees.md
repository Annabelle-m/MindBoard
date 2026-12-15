---
statut: en cours       # à faire | en cours | terminée
backlog: A-00
responsable: à compléter (piste A)
branche: A-00-base-de-donnees (travail fait sur claude/project-thread-kck43g)
---

# A-00 - Base de données

## Objectif

Recréer la base après le redémarrage du projet du 15 décembre : PostgreSQL sous Docker Compose, rôle `veille_api` aux droits limités, les 8 tables du schéma avec leurs contraintes, une base de test séparée, et une recette SQL rejouable. Tout le reste du projet s'appuie dessus.

## Dépendances

Aucune. Intègre directement les décisions D-04 (`cards.content`) et D-05 (`kind = 'post'`, domaines bloqués) du [lot 0](lot-0-cadrage.md), encore à valider par le binôme.

## Spécification liée

- Schéma : [docs/schema.md](../schema.md), créé par [db/init/01-schema.sql](../../db/init/01-schema.sql).
- Exigences de la consigne couvertes : contraintes et FK vérifiables en SQL, compte dédié, persistance, transaction.

## Fichiers livrés

| Fichier | Rôle |
| --- | --- |
| `docker-compose.yml` | PostgreSQL 17, volume nommé `pgdata`, port publié sur `127.0.0.1` seulement |
| `.env.example` | configuration sans secrets (`cp .env.example .env`) |
| `.gitattributes` | force LF sur `.sh` et `.sql` (sinon échec dans le conteneur sous Windows) |
| `db/init/00-roles.sh` | crée `veille_api`, retire les droits par défaut de `PUBLIC` |
| `db/init/01-schema.sql` | 8 tables, contraintes nommées, droits table par table |
| `db/init/02-seed.sql` | domaines bloqués initiaux |
| `db/init/03-test-db.sh` | base `mindboard_test` avec le même schéma et les mêmes droits |
| `scripts/recette/` | recette rejouable : contraintes, droits, transaction (`recette-bdd.sh`) |

## Tests à écrire avant le développement

| Critère | Test | État |
| --- | --- | --- |
| Chaque contrainte refuse une écriture invalide, contrainte identifiée | `scripts/recette/01-contraintes.sql` (21 cas) | passe |
| Supprimer une catégorie déclasse ses cartes | `01-contraintes.sql`, fin du script | passe |
| `veille_api` : opération autorisée acceptée, opérations interdites refusées | `scripts/recette/02-droits-api.sql` | passe |
| Erreur après la première écriture d'une génération : rien n'est conservé | `scripts/recette/03-transaction.sql` | passe |
| Persistance après `docker compose down` puis `up` | contrôle manuel (voir preuves) | passe |

## Notes et décisions

- **Contraintes nommées** : chaque CHECK et chaque FK composite porte un nom explicite, pour pouvoir identifier « la contrainte en cause » à l'oral.
- **Email en minuscules** imposé par un CHECK plutôt qu'un index sur `lower(email)` : l'API normalise, la base garantit, et le refus d'un doublon reste `users_email_key` comme prévu en A-02.
- **`ON DELETE SET NULL (category_id)`** (PostgreSQL 15+) : avec une FK composite, un simple `SET NULL` mettrait aussi `user_id` à NULL.
- **Pas de droit DELETE** pour `veille_api` sur `generation_sources` et `sections` : les suppressions passent par la cascade depuis `generations` ou `cards` (vérifié).
- **`users`** : `SELECT` et `INSERT` seulement, aucune route de modification ou de suppression de compte n'étant prévue (YAGNI). À élargir si une spec l'exige.
- **Limites** : 1 à 10 sources (positions 0 à 9) et 1 à 12 sections (0 à 11), alignées sur A-06 et D-06.
- **À confirmer par le binôme** : supprimer une carte retire la source mais garde la génération (une génération peut alors n'avoir plus aucune source). Alternative : `ON DELETE RESTRICT` et refus de supprimer une carte utilisée.

## Reste à faire / validations à reprendre

- [ ] Relecture par l'autre membre, en particulier les points « à confirmer ».
- [ ] Rejouer `docker compose up -d` puis `bash scripts/recette/recette-bdd.sh` sous Windows (Docker Desktop) pour vérifier les fins de ligne et la commande.
- [ ] Le binôme valide D-04 et D-05 dans [lot-0-cadrage.md](lot-0-cadrage.md).

## Preuves de recette

Contrôle du 15 décembre 2026, PostgreSQL 17 (image `postgres:17`), Docker 29, environnement Linux de l'agent :

- Initialisation d'un volume vide : les quatre scripts de `db/init/` s'exécutent sans erreur.
- `bash scripts/recette/recette-bdd.sh` : 21 règles refusées avec leur contrainte (`users_email_key`, `cards_category_fk`, `generation_sources_card_fk`, `sections_title_len`…) ; catégorie supprimée → carte gardée avec `category_id` NULL ; `veille_api` insère un utilisateur et lit `blocked_domains`, mais `DROP TABLE` et `ALTER TABLE` (« must be owner of table cards »), `CREATE TABLE` (« permission denied for schema public »), `INSERT` sur `blocked_domains`, `UPDATE` sur `users` et `DELETE` sur `sections` (« permission denied ») sont refusés ; transaction dont la 4ᵉ écriture échoue → 0 génération, 0 source, 0 section.
- Cascade avec `veille_api` : supprimer une carte retire sa source ; supprimer une génération retire ses sources et ses sections.
- Base de test : `veille_api` se connecte à `mindboard_test` et lit les 2 domaines bloqués.
- Persistance : un utilisateur inséré est retrouvé après `docker compose down` puis `docker compose up -d`.
