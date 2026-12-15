---
statut: en cours       # à faire | en cours | terminée
backlog: A-05
responsable: Annabelle (piste A)
branche: A-05-client-llm
---

# A-05 - Client LLM avec relais

## Objectif

Obtenir un résumé ou un cours au format attendu, même si un fournisseur gratuit est en panne ou à court de quota. La route et l'écriture en base arrivent avec A-06.

## Dépendances

- A-01 : fusionnée. D-06 (format JSON) : retenue.
- E-03 (clés) : Groq fonctionne ; Mistral et Gemini à débloquer, sans bloquer le développement (voir plus bas).

## Spécification liée

[generation.md](../specs/generation.md) : CA-2 à CA-5 (partie appel), CA-9, CA-14, CA-18 à CA-21. Configuration : [llm.md](../config/llm.md).

## Tests à écrire avant le développement

| Critère | Test | État |
| --- | --- | --- |
| CA-2 à CA-5, CA-9, CA-18 à CA-21 | `api/test/llm.test.ts` | écrit |
| CA-14 | `api/test/helpers/fake-llm.ts` ; `testConfig()` vide les vraies clés | écrit |
| Configuration des fournisseurs | `api/test/config.test.ts` | écrit |

## Notes et décisions

## Reste à faire / validations à reprendre

- [ ] Développer jusqu'à ce que les tests passent.
- [ ] Relecture par l'autre membre.

## Preuves de recette
