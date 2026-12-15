---
statut: en cours       # à faire | en cours | terminée
backlog: A-01
responsable: Annabelle (piste A)
branche: A-01-squelette-api
---

# A-01 - Squelette de l'API

## Objectif

Une API qui démarre, vérifie sa configuration, parle à PostgreSQL avec `veille_api` et dispose d'un harnais de tests. Toutes les routes suivantes s'appuient dessus.

## Dépendances

- D-01 (stack) : retenue.
- A-00 (base) : fusionnée. Recette rejouée sur macOS avant de commencer (voir preuves).

## Spécification liée

[socle-api.md](../specs/socle-api.md), CA-1 à CA-9. Route `GET /health` de [api.md](../api.md).

## Tests à écrire avant le développement

| Critère | Test | État |
| --- | --- | --- |
| CA-1 | `api/test/config.test.ts` | passe |
| CA-2, CA-3, CA-9 | `api/test/health.test.ts` | passe |
| CA-4, CA-5, CA-6 | `api/test/errors.test.ts` | passe |
| CA-7 | `api/test/logs.test.ts` | passe |
| CA-8 | `api/test/harness.test.ts` | passe |

## Lancer l'API et les tests

Base démarrée (`docker compose up -d`) et `.env` rempli, depuis `api/` :

```
npm install
npm run dev        # API sur http://localhost:3000, relancée à chaque modification
npm test           # tests sur POSTGRES_TEST_DB
npm run typecheck
```

## Notes et décisions

- **Pas d'étape de compilation** : `tsx` exécute directement le TypeScript et `tsc` ne fait que vérifier les types.
- **Écoute sur `127.0.0.1` seulement** : l'API n'est pas visible depuis le réseau.
- **`JWT_SECRET` et `LLM_KEY_ENCRYPTION_KEY`** ne sont pas encore exigés au démarrage : A-02 et A-07 les ajouteront à `src/config.ts` en même temps que le code qui s'en sert.
- **Journaux** : les champs d'une erreur sont choisis un par un (`serializeError`), car PostgreSQL recopie la ligne refusée dans `detail`. Le nom de la contrainte est gardé pour le diagnostic.
- **Type de contenu non pris en charge** : 400 `VALIDATION_ERROR` et non 415, absent du contrat.
- **À décider par le binôme avant A-03** : la limite de 256 Ko par corps est en octets, celle de `content` (100 000) en caractères. Un texte français tient, mais 100 000 caractères chinois ou japonais font environ 300 Ko et seraient refusés (413) alors que la spec les accepte. Proposition : passer la limite du corps à 512 Ko.

## Reste à faire / validations à reprendre

- [ ] Relecture par l'autre membre.
- [ ] À la fusion, avec l'accord du binôme : mettre à jour `docs/CURRENTS.md`.

## Preuves de recette

Contrôle du 15 décembre 2026, macOS, Node 26, PostgreSQL 17 (Docker 29) :

- Base A-00 : `bash scripts/recette/recette-bdd.sh` passe (21 règles refusées, droits de `veille_api`, transaction annulée).
- `npm test` : 22 tests passent ; `npm run typecheck` sans erreur.
- Test CA-7 éprouvé : sans `serializeError`, il échoue, car le contenu privé apparaît dans les journaux.
- API lancée, puis `docker compose down` : `/health` passe à 503. Après `docker compose up -d` : 200, sans relancer l'API.
- `API_DB_PASSWORD` vide : arrêt immédiat, la variable est nommée.
