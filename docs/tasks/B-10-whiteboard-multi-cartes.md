---
statut: en cours       # relecture par la piste A, puis essai avec une vraie clé LLM
backlog: B-10
responsable: Tom (piste B)
branche: B-10-whiteboard-multi-cartes (travail fait sur claude/project-thread-r35lf4, même PR que B-09)
---

# B-10 - Whiteboard : génération multi-cartes

## Objectif

Depuis le whiteboard, obtenir un résumé ou un cours à partir de plusieurs cartes, dans l'ordre choisi par l'utilisateur.

## Dépendances

- B-05 (whiteboard) et B-09 (vue d'une génération) : B-05 fusionnée, B-09 dans la même PR (commit précédent).
- A-06 (`POST /generations`) : fusionnée.

## Spécification liée

- [docs/specs/generation.md](../specs/generation.md) : **CA-17** (l'ordre de sélection devient l'ordre des sources), **CA-15** (attente, boutons désactivés, message en cas de 503).
- Route : `POST /generations` (1 à 10 cartes).

## Tests à écrire avant le développement

| Critère | Test (fichier et nom) | État |
| --- | --- | --- |
| CA-17 ordre envoyé à l'API, ordre de sélection | `extension/tests/generations.test.ts` « Génération multi-cartes depuis le whiteboard » | passe |
| Limite de 10 cartes | même bloc, « au plus 10 cartes » | passe |
| CA-15 messages 503 et 404 | même bloc, « CA-15 » | passe |
| CA-15 et CA-17 dans le navigateur | `npm run check:chrome` (étapes « B-10 ») | passe sous Chromium, fausse API et vraie API avec faux LLM |

## Notes et décisions

- **Sélection** : Maj+clic (ou Ctrl+clic, Cmd+clic sur Mac) sur une carte l'ajoute à la fin de la sélection ou l'en retire ; un clic simple ouvre toujours le détail. Le détail d'une carte propose aussi « Ajouter à la sélection » / « Retirer de la sélection », pour qui ne connaît pas le raccourci. Une aide en bas de la barre latérale explique le raccourci.
- **Ordre visible** : chaque carte sélectionnée porte un numéro (1, 2, 3…), qui sera sa position dans les sources. Retirer une carte fait remonter les suivantes ; la réajouter la remet à la fin.
- **Barre de sélection** (en haut, visible dès qu'une carte est sélectionnée) : nombre de cartes, « Résumer », « Cours », « Vider la sélection ».
- **Limite** : 10 cartes au plus (limite de l'API) ; la onzième est refusée avec un message.
- **Pendant la génération** : indicateur d'attente, boutons désactivés (pas de double envoi). La génération tourne dans l'onglet du whiteboard (pas dans l'arrière-plan comme le popup de B-08) : un onglet n'est pas soumis à la limite de 30 s des service workers. Fermer l'onglet pendant l'attente perd le résultat à l'écran, mais l'API l'enregistre quand même : il apparaît ensuite dans le détail des cartes (B-09).
- **Résultat** : ouvert dans un nouvel onglet, la sélection est vidée et la liste des résumés et cours du détail est relue. En cas d'échec (503, carte supprimée entre-temps…), la sélection est gardée pour réessayer.
- **Filtre** : la sélection est conservée quand on change de filtre de catégorie, même si des cartes sélectionnées sont masquées ; le nombre affiché compte toutes les cartes sélectionnées.

## Reste à faire / validations à reprendre

- [ ] Essai dans Firefox : Maj+clic et Ctrl+clic sur une carte (Ctrl+clic ouvre le menu contextuel sur Mac : utiliser Cmd+clic ou Maj+clic).
- [ ] Essai avec une vraie clé LLM sur 3 cartes : vérifier que le cours suit l'ordre des sources.
- [ ] Relecture par la piste A.

## Preuves de recette

Contrôle du 15 décembre 2026, environnement Linux de l'agent (Chromium de Playwright 1.63, PostgreSQL 16 local), pour B-09 et B-10 :

- `npm test` : 143 tests passent (14 dans `generations.test.ts`). `npm run typecheck` : aucune erreur. `npm run lint:firefox` : 0 erreur, 5 avertissements connus (dont un dans DOMPurify, voir B-09).
- `npm run check:chrome` : 55 contrôles passent avec la fausse API, et avec la vraie API branchée sur `scripts/fake-llm.mjs`. Pour B-10 : Maj+clic et Ctrl+clic numérotent les cartes dans l'ordre de sélection ; cours de 3 cartes dont les sources dans l'API et dans la vue suivent cet ordre ; indicateur et boutons désactivés pendant l'attente ; sélection vidée après réussite ; ajout depuis le détail ; 503 → message, sélection gardée.
