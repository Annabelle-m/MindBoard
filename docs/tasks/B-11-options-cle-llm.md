---
statut: en cours       # relecture par la piste A, puis essai avec une vraie clé
backlog: B-11
responsable: Tom (piste B)
branche: B-11-options-cle-llm (travail fait sur claude/project-thread-r35lf4)
---

# B-11 - Page d'options : clé LLM

## Objectif

Permettre à l'utilisateur de rattacher son propre fournisseur LLM (URL, modèle, clé) depuis la page d'options, sans que la clé reste jamais dans l'extension. Dernier ticket du lot 4.

## Dépendances

- B-01 (page d'options) : fusionnée. A-07 (`/me/llm-key`) : fusionnée (PR 18).

## Spécification liée

- [docs/specs/cle-api.md](../specs/cle-api.md) : **CA-7** (afficher `••••1234`, remplacer, supprimer ; champ vidé après l'envoi ; clé jamais conservée dans l'extension), **CA-3** et **CA-5** côté affichage.
- Routes : `GET`, `PUT`, `DELETE /me/llm-key`.

## Tests à écrire avant le développement

| Critère | Test (fichier et nom) | État |
| --- | --- | --- |
| CA-5 (404 → aucune clé), routes appelées | `extension/tests/llm-key.test.ts` « getLlmKey », « deleteLlmKey » | passe |
| CA-7 clé jamais dans `chrome.storage` | `extension/tests/llm-key.test.ts` « saveLlmKey » | passe |
| CA-7 `••••1234`, CA-3 messages par champ | `extension/tests/llm-key.test.ts` « Affichage » | passe |
| CA-7 dans le navigateur | `npm run check:chrome` (étapes « B-11 ») | passe sous Chromium, fausse API et vraie API |

## Notes et décisions

- **Section « Clé LLM personnelle »** dans la page d'options, sous l'URL de l'API. Sans session, elle invite à se connecter depuis le popup ; elle suit `onTokenChange` (connexion ou déconnexion dans le popup).
- **Affichage** : « Clé ••••1234 · modèle · URL · mise à jour le … », ou « Aucune clé enregistrée : les générations utilisent le relais gratuit ».
- **Remplacer** : l'URL et le modèle de la clé actuelle sont préremplis ; la clé doit être saisie de nouveau (l'API exige les trois champs et ne renvoie jamais la clé). Le bouton devient « Remplacer la clé ».
- **Champ de la clé** : `type="password"`, sans saisie automatique ni correcteur. Il est vidé **dès l'envoi**, que l'API accepte ou refuse (CA-7) : en cas de refus, il faut la ressaisir.
- **Jamais conservée** : la clé n'est passée qu'à `PUT /me/llm-key`, jamais à `chrome.storage`. Le contrôle Chromium relit tout `chrome.storage.local` après chaque envoi.
- **Supprimer** : confirmation, puis `DELETE`. Une clé déjà supprimée ailleurs (404) n'est pas une erreur.
- **Validation** : faite par l'API ; l'extension traduit chaque champ refusé en message (URL en `https://` sans identifiant, `?` ni `#` ; modèle de 1 à 200 caractères ; clé de 8 à 500 caractères sans espace ni accent).
- **Aucune permission d'hôte** pour le fournisseur : l'extension ne parle qu'à l'API, c'est l'API qui appelle le fournisseur.
- **Changement d'URL de l'API** : la section est rechargée (un autre serveur peut avoir une autre clé).
- **Fausse API** : routes `/me/llm-key` ajoutées (clé gardée en mémoire, jamais renvoyée).

## Reste à faire / validations à reprendre

- [ ] Essai avec une vraie clé (OpenAI ou autre fournisseur compatible) : l'enregistrer, lancer un résumé, vérifier « Généré par user » sur la page du résumé.
- [ ] Même parcours dans Firefox.
- [ ] Relecture par la piste A.

## Preuves de recette

Contrôle du 15 décembre 2026, environnement Linux de l'agent (Chromium de Playwright 1.63, PostgreSQL 16 local) :

- `npm test` : 153 tests passent (10 dans `llm-key.test.ts`). `npm run typecheck` : aucune erreur. `npm run lint:firefox` : 0 erreur, 5 avertissements connus.
- `npm run check:chrome` : 62 contrôles passent avec la fausse API, puis avec la vraie API (avec A-07). Pour B-11 : « Aucune clé » ; URL en `http://` refusée avec message, champ vidé, rien d'enregistré ; clé enregistrée → `••••1234`, champ vidé, rien dans `chrome.storage`, l'API ne renvoie que les 4 derniers caractères ; après rechargement, URL et modèle préremplis ; remplacement → `••••9876` ; suppression annulée puis confirmée ; déconnexion → invitation à se connecter.
- Avec la vraie API, les journaux de l'API ne contiennent aucune des clés de test.
