---
statut: en cours       # à faire | en cours | terminée
backlog: A-06
responsable: Annabelle (piste A)
branche: A-06-generations
---

# A-06 - Génération en transaction

## Objectif

Créer un résumé ou un cours à partir d'une ou plusieurs cartes et l'enregistrer en entier ou pas du tout. C'est la transaction exigée par la consigne. Débloque B-08 et B-09.

## Dépendances

- A-03 et A-05 : fusionnées.

## Spécification liée

[generation.md](../specs/generation.md), CA-1 à CA-14, CA-22 à CA-24 (CA-15 à CA-17 relèvent de la piste B). Routes `/generations` de [api.md](../api.md).

## Tests à écrire avant le développement

| Critère | Test | État |
| --- | --- | --- |
| CA-1 à CA-14, CA-22, CA-23 | `api/test/generations.test.ts` | passe |
| CA-24 | `api/test/llm.test.ts` | passe |

## Notes et décisions

- **La transaction est dans `saveGeneration`** (`src/generations.ts`) : `BEGIN`, la génération, ses sources, ses sections, `COMMIT`. À la moindre erreur, `ROLLBACK`. Toutes les requêtes passent par la même connexion, car une transaction appartient à une connexion.
- **Pourquoi tout doit réussir ensemble** : un cours dont la 4ᵉ section manque, ou sans ses sources, serait faux sans que rien ne le signale.
- **LLM appelé avant `BEGIN`** : l'attente peut durer des dizaines de secondes. Un test vérifie qu'aucune connexion n'est occupée pendant ce temps (CA-22).
- **Carte supprimée pendant l'appel au LLM** : la clé étrangère `generation_sources_card_fk` refuse la source, tout est annulé et l'API répond 404 (CA-23).
- **Une requête par section** plutôt qu'une seule insertion groupée : 22 lignes au plus, et l'échec de la 4ᵉ section est facile à montrer.
- **Accents illisibles (CA-24)** : en situation réelle, `gemini-flash-lite-latest` a écrit `donn&eacutees` dans 5 réponses sur 14, pour un cours à deux sources. Une consigne ramène ce nombre à 2 sur 14 ; un contrôle refuse les réponses restantes et passe au fournisseur suivant.

## Reste à faire / validations à reprendre

- [ ] Relecture par l'autre membre.
- [ ] **À décider par le binôme : modèle Gemini.** Sur le cas qui posait problème, `gemini-3.1-flash-lite` réussit 12 fois sur 12, sans 503 ni accent illisible, en 9 s en moyenne au lieu de 2. `gemini-flash-lite-latest` échoue plus souvent et fait alors appel à Groq, dont la limite par minute est basse. Seule la variable `GEMINI_MODEL` change.
- [ ] À la fusion, avec l'accord du binôme : mettre à jour `docs/CURRENTS.md` (A-05, A-06, et les validations « Transaction », « Ordre des sources » et « Relais LLM »).

## Preuves de recette

Contrôle du 15 décembre 2026, PostgreSQL 17 (Docker 29) :

- `npm test` : 204 tests passent, sous macOS avec Node 26 et sous Linux avec Node 22 après `npm ci` ; `npm run typecheck` sans erreur.
- Transaction : la 4ᵉ section échoue (`sections_title_len`) → 0 génération, 0 source, 0 section. **Sans `BEGIN`, 4 tests échouent** : ils prouvent bien l'annulation.
- Ordre : si les sources sont enregistrées dans un autre ordre, le test CA-1 échoue.
- Vrai serveur et vrais fournisseurs : un cours à partir de deux cartes et un résumé créés en 2 à 3 s, puis relus dans la liste. Gemini a produit le premier ; Groq a pris le relais pour le second.
