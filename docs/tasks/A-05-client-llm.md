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
| CA-2 à CA-5, CA-9, CA-18 à CA-21 | `api/test/llm.test.ts` | passe |
| CA-14 | `api/test/helpers/fake-llm.ts` ; `testConfig()` vide les vraies clés | passe |
| Configuration des fournisseurs | `api/test/config.test.ts` | passe |

## Notes et décisions

- **Pas de bibliothèque OpenAI** : `fetch` suffit pour une seule route, commune aux trois fournisseurs.
- **Toute erreur HTTP fait passer au suivant**, pas seulement 429 et 5xx. L'essai réel l'a montré : Mistral répond 402 et Groq 413, deux cas que la spec ne prévoyait pas.
- **La réponse du LLM est une donnée non fiable** : validée avec les mêmes limites que les tables, pour qu'une réponse acceptée puisse toujours être écrite en base.
- **Délimiteur protégé** : `<source` et `</source` dans une page deviennent `‹source`, pour que la page ne puisse pas sortir de son bloc et passer pour une consigne.
- **Journaux** : fournisseur, modèle et raison (statut HTTP ou champ non conforme), jamais la clé, la page ou la réponse.
- **Ordre Gemini lite, Mistral, Groq** et budget réduit à 20 000 caractères pour Groq (demande d'Annabelle, 15 décembre, à confirmer par Tom). Le budget est porté par le fournisseur : au relais, le prompt est reconstruit à la bonne taille.
- **Schéma JSON strict envoyé au fournisseur** : Gemini lite ajoutait parfois un caractère parasite à la fin de son JSON (3 réponses sur 7). Avec le schéma, 8 réponses sur 8 sont conformes.
- **Réponses en français**, même pour une page en anglais. La spec ne précisait pas la langue : à confirmer par le binôme.
- **Attente maximale** : 30 s par fournisseur, donc environ 90 s si les trois ne répondent pas.

## Reste à faire / validations à reprendre

- [ ] Relecture par l'autre membre.
- [ ] Chacun met `GEMINI_MODEL=gemini-flash-lite-latest` dans son `.env` (déjà fait chez Annabelle).
- [ ] Le binôme reporte le nouvel ordre dans `docs/BACKLOG.md` (A-05) et `docs/CURRENTS.md` (ligne LLM), qui citent encore Groq en premier.
- [ ] **E-03, Mistral** : activer l'offre gratuite « Experiment » sur console.mistral.ai, puis relancer `node scripts/test-llm-keys.mjs`.

## Preuves de recette

Contrôle du 15 décembre 2026 :

- `npm test` : tous les tests passent, sous macOS avec Node 26 et sous Linux avec Node 22 après `npm ci` ; `npm run typecheck` sans erreur.
- Tests éprouvés : sans la protection du délimiteur, sans la validation de la réponse ou sans la correction des emojis coupés, des tests échouent.
- Relais avec de vrais fournisseurs, dans l'ordre inverse : Gemini en délai dépassé, Mistral en 402, puis Groq produit le résumé. Mesures détaillées dans [llm.md](../config/llm.md).
