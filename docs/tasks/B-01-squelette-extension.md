---
statut: en cours       # relecture par la piste A, puis essai manuel dans Firefox
backlog: B-01
responsable: Tom (piste B)
branche: B-01-squelette-extension (travail fait sur claude/project-thread-r35lf4)
---

# B-01 - Squelette de l'extension

## Objectif

Une extension Manifest V3 unique qui se charge dans Chrome et dans Firefox, avec ses trois pages (popup, whiteboard, options) et un module unique d'appel à l'API. Les tâches B-02 à B-11 s'appuient dessus.

## Dépendances

- D-02 (stack de l'extension) : retenue le 15 décembre ([lot 0](lot-0-cadrage.md)).
- Aucune route de l'API n'est nécessaire : les tests remplacent `fetch` et `chrome.storage`, et la vérification sous Chromium utilise un faux serveur `/health`.

## Spécification liée

Pas de spec fonctionnelle dédiée : B-01 n'a pas de comportement visible par l'utilisateur au-delà du socle. Les critères ci-dessous sont tirés de l'entrée B-01 du [backlog](../BACKLOG.md), du [contrat d'API](../api.md) (URL de base, format des erreurs, 401) et de la [spec popup](../specs/popup.md) (CA-4, message « Serveur injoignable »).

- **CA-1** Un seul manifest V3 : `background.service_worker` (Chrome) et `background.scripts` (Firefox) pointent sur le même fichier ; `browser_specific_settings.gecko.id` est présent.
- **CA-2** Les pages popup, whiteboard et options sont déclarées et livrées avec leur script.
- **CA-3** Permissions minimales : `activeTab`, `scripting`, `storage` ; `host_permissions` limitées à l'API par défaut (`http://localhost/*`) ; une autre URL d'API n'est autorisée qu'à la demande (`optional_host_permissions`) ; aucun script de contenu permanent.
- **CA-4** URL de base configurable : `http://localhost:3000` par défaut, réglée dans les options, utilisée dès l'appel suivant ; une URL invalide (autre que http/https, avec identifiants, paramètres ou ancre) est refusée.
- **CA-5** Le jeton stocké est ajouté en `Authorization: Bearer` ; les routes publiques ne l'envoient pas.
- **CA-6** Un 401 sur une route protégée supprime le jeton, ce qui ramène le popup à l'écran de connexion et le whiteboard au message « connectez-vous » ; un 401 sur `/auth/login` ne touche pas au stockage.
- **CA-7** Une erreur au format du contrat devient `ApiError` (statut, code, message, détails) ; serveur injoignable → `NetworkError` avec le message de la spec popup.
- **CA-8** Aucun code distant ni secret dans le build.
- **CA-9** L'extension se charge sans erreur dans Chrome et dans Firefox.

## Tests à écrire avant le développement

| Critère | Test (fichier et nom) | État |
| --- | --- | --- |
| CA-1, CA-2, CA-3, CA-8 | `extension/tests/manifest.test.ts` | passe |
| CA-3, CA-4, CA-5 | `extension/tests/storage.test.ts` | passe |
| CA-4 à CA-7 | `extension/tests/api.test.ts` | passe |
| CA-9 (Chrome) | `npm run check:chrome` (`extension/scripts/check-chrome.mjs`) | passe sous Chromium |
| CA-9 (Firefox) | `npm run lint:firefox` + chargement manuel | lint passe ; chargement manuel à faire |

## Fichiers livrés

| Fichier | Rôle |
| --- | --- |
| `extension/static/manifest.json` | manifest unique Chrome / Firefox |
| `extension/static/*.html`, `styles.css` | pages popup, whiteboard, options |
| `extension/src/lib/api.ts` | module unique d'appel à l'API |
| `extension/src/lib/storage.ts` | URL de l'API et jeton dans `chrome.storage.local` |
| `extension/src/background.ts` | arrière-plan (vide pour l'instant) |
| `extension/src/{popup,whiteboard,options}/*.ts` | logique des pages |
| `extension/scripts/build.mjs` | build esbuild vers `extension/dist/` |
| `extension/scripts/check-chrome.mjs` | chargement réel dans Chromium avec un faux `/health` |

Commandes, depuis `extension/` : `npm install`, `npm run build`, `npm test`, `npm run typecheck`, `npm run lint:firefox`, `npm run check:chrome` (la première fois : `npx playwright install chromium`).

Charger l'extension : Chrome → `chrome://extensions`, mode développeur, « Charger l'extension non empaquetée », dossier `extension/dist`. Firefox → `about:debugging#/runtime/this-firefox`, « Charger un module complémentaire temporaire », fichier `extension/dist/manifest.json`.

## Notes et décisions

- **Vitest pour l'extension** : même outil que l'API (D-01), pour un seul style de test dans le dépôt. `chrome.storage` est remplacé par un faux en mémoire (`tests/fake-chrome.ts`).
- **URL d'API configurable et permissions** : `host_permissions` ne peut pas suivre un réglage. Le manifest autorise seulement `http://localhost/*` (le port n'entre pas dans les motifs) et déclare `http://*/*` et `https://*/*` en `optional_host_permissions`. Enregistrer une URL dans les options demande l'accès à cet hôte précis ; rien n'est accordé d'avance.
- **401** : le module `api.ts` supprime le jeton ; les pages écoutent `chrome.storage.onChanged` et basculent d'elles-mêmes. Pas de redirection codée dans chaque appel.
- **Firefox** : `strict_min_version` 128 (ESR actuelle), version à partir de laquelle les `host_permissions` d'un MV3 sont accordées à l'installation. `gecko.id` = `mindboard@mindboard.local`, valeur provisoire à changer si besoin.
- **`data_collection_permissions`** : non déclarée. Cette clé n'est exigée que pour publier sur addons.mozilla.org, et la publication n'est pas prévue (décision de Tom, 15 déc.). L'avertissement de `web-ext lint` est donc attendu.
- **Écrans provisoires** : le popup affiche « Connexion : à venir (B-02) » ; le whiteboard, « Les cartes s'afficheront ici (B-05) ».

## Reste à faire / validations à reprendre

- [ ] Charger `extension/dist` dans Firefox (`about:debugging`) : aucune erreur, popup et options s'ouvrent, « Tester la connexion » sur une API démarrée.
- [ ] Charger `extension/dist` dans Chrome sous Windows : mêmes contrôles.
- [ ] Relecture par la piste A.

## Preuves de recette

Contrôle du 15 décembre 2026, environnement Linux de l'agent (Node 22.23, Chromium de Playwright 1.63) :

- `npm test` : 27 tests passent (3 fichiers). `npm run typecheck` : aucune erreur.
- `npm run check:chrome` : service worker démarré, popup et whiteboard en état « non connecté », options avec `http://localhost:3000` par défaut, `GET /health` joint un faux serveur sans en-têtes CORS, aucune erreur dans les pages.
- `npm run lint:firefox` : 0 erreur, 2 avertissements. `BACKGROUND_SERVICE_WORKER_IGNORED` est attendu (clé destinée à Chrome) ; `MISSING_DATA_COLLECTION_PERMISSIONS` est attendu (pas de publication prévue).
