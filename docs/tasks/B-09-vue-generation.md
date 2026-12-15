---
statut: en cours       # relecture par la piste A, puis essai avec une vraie clé LLM
backlog: B-09
responsable: Tom (piste B)
branche: B-09-vue-generation (travail fait sur claude/project-thread-r35lf4, même PR que B-10)
---

# B-09 - Vue d'une génération

## Objectif

Lire un résumé ou un cours dans un onglet de l'extension : titre, sources cliquables, fournisseur et modèle, sections dans l'ordre, avec le Markdown du LLM rendu sans risque. Depuis une carte du whiteboard, retrouver tous ses résumés et cours.

## Dépendances

- A-06 (`GET /generations`, `GET /generations/:id`) : fusionnée.
- B-08 : fusionnée. Elle ouvrait une page minimale `generation.html?id=…` (texte brut), remplacée ici.

## Spécification liée

- [docs/specs/generation.md](../specs/generation.md) : **CA-16** (titre, sections dans l'ordre, sources cliquables, fournisseur et modèle, Markdown assaini par DOMPurify).
- Routes : `GET /generations/:id`, `GET /generations?card_id=`.

## Tests à écrire avant le développement

| Critère | Test (fichier et nom) | État |
| --- | --- | --- |
| CA-16 Markdown assaini | `extension/tests/generations.test.ts` « renderMarkdown » | passe |
| Routes appelées, ordre de la liste | `extension/tests/generations.test.ts` « API des générations » | passe |
| CA-16 dans le navigateur | `npm run check:chrome` (étapes « B-09 ») | passe sous Chromium, fausse API et vraie API avec faux LLM |

## Notes et décisions

- **Markdown** : converti par `marked`, puis assaini par DOMPurify (`src/lib/markdown.ts`). DOMPurify renvoie un fragment DOM inséré avec `append()` : aucun `innerHTML` dans notre code.
- **Balises autorisées** : seulement celles du Markdown courant (paragraphes, titres, listes, gras, italique, code, citations, tableaux, liens). **Pas d'image** : une image chargerait une adresse choisie par le LLM, qui peut venir d'une page piégée (pistage). Le texte alternatif disparaît aussi.
- **Liens** : seuls `http:`, `https:` et `mailto:` gardent leur `href` ; les autres (`javascript:`, `data:`, pages de l'extension) deviennent du texte simple. Tous s'ouvrent dans un nouvel onglet avec `rel="noopener noreferrer"`.
- **Sources** : titre cliquable vers la page (`http`/`https` seulement), domaine, et lien « voir la carte » vers `whiteboard.html?card=…`. Si toutes les cartes sources ont été supprimées, la page l'indique (la génération reste lisible, spec « Suppression d'une carte source »).
- **Fournisseur et modèle** : affichés tels que l'API les renvoie (« Généré par gemini (modèle …) »), avec la date.
- **Whiteboard** : le détail d'une carte liste ses résumés et cours (type, titre, date), les plus récents d'abord ; chaque lien ouvre la génération dans un nouvel onglet.
- **Outils de test** : la fausse API et `scripts/fake-llm.mjs` renvoient maintenant une section « Pièges » (script, image avec `onerror`, lien `javascript:`). Le contrôle Chromium vérifie que rien n'est exécuté, que l'image n'est jamais demandée au serveur, et que le lien piégé n'a plus de `href`.
- **Taille** : `generation.js` passe à environ 160 Ko (marked et DOMPurify, non minifiés). Seule la page de génération les charge.
- **`web-ext lint`** : un avertissement `UNSAFE_VAR_ASSIGNMENT` de plus, dans le code de DOMPurify lui-même (il analyse le HTML dans un document à part, jamais affiché).

## Reste à faire / validations à reprendre

- [ ] Contrôle visuel de la page dans Chrome et Firefox, avec une vraie réponse de LLM (titres, listes, code, tableaux).
- [ ] Relecture par la piste A.

## Preuves de recette

Contrôle du 15 décembre 2026, environnement Linux de l'agent (Chromium de Playwright 1.63, PostgreSQL 16 local) :

- `npm test`, `npm run typecheck`, `npm run lint:firefox` : voir [B-10](B-10-whiteboard-multi-cartes.md#preuves-de-recette) (contrôle commun).
- `npm run check:chrome` avec la fausse API, puis avec la vraie API branchée sur `scripts/fake-llm.mjs`. Pour B-09 : type, titre, date, fournisseur et modèle, sources dans l'ordre (lien vers la page et vers la carte), sections dans l'ordre avec le Markdown rendu ; section piégée : ni script ni image dans la page, titre de l'onglet inchangé, image jamais demandée au serveur, lien `javascript:` sans `href` ; dans le whiteboard, la carte liste son cours puis son résumé et le lien ouvre le cours.
