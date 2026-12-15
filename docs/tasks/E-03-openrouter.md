---
statut: en cours       # à faire | en cours | terminée
backlog: E-03
responsable: Annabelle (piste A)
branche: E-03-openrouter
---

# E-03 - OpenRouter à la place de Mistral

## Objectif

Garder trois fournisseurs dans le relais : Mistral n'a plus d'offre gratuite utilisable (402).

## Spécification liée

[generation.md](../specs/generation.md), CA-25 et ordre du relais. Mesures et choix du modèle : [llm.md](../config/llm.md).

## Tests écrits avant le développement

| Critère | Test | État |
| --- | --- | --- |
| Ordre du relais, réflexion désactivée | `api/test/config.test.ts` | passe |
| CA-25 | `api/test/llm.test.ts` | passe |
| La base accepte chaque fournisseur | `api/test/generations.test.ts` | passe |

## À faire par chaque membre après la fusion

1. Dans son `.env`, remplacer les trois lignes `MISTRAL_…` par celles de `.env.example` et y mettre sa clé (openrouter.ai, section Keys).
2. Mettre à jour la contrainte `generations_provider_check`. Soit recréer la base avec `docker compose down -v` puis `docker compose up -d` (**efface les données**), soit garder ses données, depuis la racine du dépôt :

```bash
set -a; . ./.env; set +a
for base in "$POSTGRES_DB" "$POSTGRES_TEST_DB"; do
  docker compose exec -T db psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$base" <<'SQL'
BEGIN;
ALTER TABLE generations DROP CONSTRAINT generations_provider_check;
ALTER TABLE generations ADD CONSTRAINT generations_provider_check
  CHECK (provider IN ('user', 'groq', 'openrouter', 'gemini'));
COMMIT;
SQL
done
```

3. Vérifier avec `node scripts/test-llm-keys.mjs`.

Déjà fait chez Annabelle.

## Notes et décisions

- **Réflexion désactivée** (`reasoning: { enabled: false }`) : sans cela, les cours dépassent 30 secondes. L'option est portée par le fournisseur (`extraBody`), le client reste commun.
- **Une génération déjà produite par Mistral** ferait échouer l'`ALTER TABLE`, sans rien modifier. Il n'y en avait aucune chez Annabelle.

## Reste à faire / validations à reprendre

- [ ] Relecture par l'autre membre.

## Preuves de recette

Contrôle du 15 décembre 2026 :

- `npm test` : 209 tests passent ; `npm run typecheck` sans erreur.
- Contrainte modifiée dans la base locale sans perte (3 générations avant et après). Base neuve créée par `db/init/` : contrainte à jour dans les deux bases.
- `node scripts/test-llm-keys.mjs` : les trois fournisseurs répondent au format attendu.
- Gemini rendu indisponible : OpenRouter prend le relais sur un long article.
