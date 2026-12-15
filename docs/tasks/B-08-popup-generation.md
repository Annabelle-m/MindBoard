---
statut: en cours       # relecture par la piste A, puis essai avec une vraie clé LLM
backlog: B-08
responsable: Tom (piste B)
branche: B-08-popup-generation (travail fait sur claude/project-thread-r35lf4)
---

# B-08 - Popup « Résumer » et « Cours »

## Objectif

Depuis le popup, obtenir en un clic un résumé ou un petit cours de la page courante. La page est enregistrée si besoin, et le résultat s'ouvre dans un onglet quand il est prêt.

## Dépendances

- B-04 (popup « Enregistrer ») : fusionnée. A-06 (`POST /generations`) : fusionnée.
- B-09 (vue d'une génération) : pas encore faite. B-08 ouvre `generation.html?id=…`, une **page minimale** (titre et sections en texte brut) que B-09 complétera.

## Spécification liée

- [docs/specs/popup.md](../specs/popup.md) : **CA-5** (carte créée si besoin, jamais en double), **CA-6** (attente, boutons désactivés, pas de double envoi), **CA-7** (503), **CA-8** (`textContent`).
- [docs/specs/generation.md](../specs/generation.md) : **CA-15**.
- Routes : `POST /cards`, `POST /generations`, `GET /generations/:id`.

## Tests à écrire avant le développement

| Critère | Test (fichier et nom) | État |
| --- | --- | --- |
| CA-5, CA-7 | `extension/tests/generate.test.ts` « generateFromPage » | passe |
| CA-6 (double clic, une génération par page) | `extension/tests/generate.test.ts` « createRunner » | passe |
| Maintien du service worker | `extension/tests/generate.test.ts` « withKeepAlive » | passe |
| CA-5 à CA-7 dans le navigateur | `npm run check:chrome` (étapes « B-08 ») | passe sous Chromium, fausse API et vraie API avec faux LLM |

## Notes et décisions

- **Génération en arrière-plan** : une génération peut durer plusieurs dizaines de secondes (relais entre fournisseurs). Si elle tournait dans le popup, fermer le popup l'interromprait. Le popup envoie donc la demande au script d'arrière-plan (`background.ts`), qui enregistre la carte, appelle `POST /generations`, puis ouvre le résultat dans un onglet. Le popup peut être fermé pendant l'attente.
- **Limite de 30 s du service worker de Chrome** : Chrome arrête un service worker quand une réponse `fetch()` met plus de 30 s à arriver, sauf si l'extension appelle une de ses API entre-temps ([documentation Chrome](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle)). `withKeepAlive` appelle `chrome.runtime.getPlatformInfo()` toutes les 20 s pendant la génération.
- **Une génération à la fois par page** : un deuxième clic, ou un clic dans un popup rouvert, n'envoie rien ; le popup rouvert affiche l'indicateur d'attente.
- **Erreur popup fermé** : l'icône de l'extension affiche « ! » et le message s'affiche à la prochaine ouverture du popup. Pendant la génération, l'icône affiche « … ».
- **Messages des pages de l'extension seulement** : l'arrière-plan ignore les messages qui ne viennent pas d'une page de l'extension.
- **Type et catégorie** : si la page n'est pas encore enregistrée, la carte prend le type et la catégorie choisis dans le popup.
- **Outils de test** : la fausse API répond à `POST /generations` après 800 ms (503 si une source contient « LLM indisponible »). `scripts/fake-llm.mjs` imite un fournisseur au format d'OpenAI pour essayer la vraie API sans clé.

## Reste à faire / validations à reprendre

- [ ] Essai manuel dans Chrome avec une vraie clé LLM : cliquer sur « Résumer », **fermer le popup**, vérifier que l'onglet du résumé s'ouvre. Le contrôle automatique ne le prouve pas : Playwright reste attaché au service worker, ce qui peut l'empêcher de s'arrêter.
- [ ] Même essai dans Firefox.
- [ ] B-09 : remplacer la page minimale `generation.html` (Markdown assaini, sources, fournisseur et modèle).
- [ ] Relecture par la piste A.

## Preuves de recette

Contrôle du 15 décembre 2026, environnement Linux de l'agent (Chromium de Playwright 1.63, PostgreSQL 16 local) :

- `npm test` : 129 tests passent (dont 9 pour B-08). `npm run typecheck` : aucune erreur. `npm run lint:firefox` : 0 erreur.
- `npm run check:chrome` : 45 contrôles passent avec la fausse API, et avec la vraie API branchée sur `scripts/fake-llm.mjs`. Pour B-08 : indicateur et boutons désactivés (aussi dans un popup rouvert), carte créée puis résumé ouvert dans un onglet, un seul envoi malgré un second clic, « Cours » sur la même page sans nouvelle carte, 503 → message et boutons réactivés.
- Génération de plus de 30 s : vraie API avec un premier faux fournisseur qui échoue après 25 s et un second qui répond après 12 s (environ 37 s au total). Les deux générations ont abouti et se sont ouvertes dans un onglet.
