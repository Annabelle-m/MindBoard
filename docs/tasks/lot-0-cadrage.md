---
statut: terminée (reste E-03 : clés à créer)       # à faire | en cours | terminée
backlog: D-01 à D-06, E-01, E-02, E-03
responsable: binôme (Tom et Annabelle)
branche: lot-0-cadrage
---

<!-- Fichier unique pour le lot 0, prévu par le backlog. Les décisions sont « retenues » le
15 décembre pour démarrer : un membre qui n'est pas d'accord le note dans « Reste à faire » et
la décision est rediscutée avant la tâche qui en dépend. -->

# Lot 0 - Décisions de cadrage

## Objectif

Prendre les six décisions qui bloquent tout le reste, puis écrire les specs (E-01), le contrat d'API (E-02) et l'outillage des clés LLM (E-03), pour que la piste A (API et base) et la piste B (extension) démarrent en parallèle.

## Dépendances

Aucune. Le projet repart de zéro le 15 décembre : la base n'existe plus. Sa création fait l'objet de la tâche [A-00](A-00-base-de-donnees.md), qui intègre directement D-04 et D-05 dans le schéma.

## Récapitulatif

| ID | Décision | Proposition | État |
| --- | --- | --- | --- |
| D-01 | Stack de l'API | Node 22, TypeScript, Fastify, zod, `pg`, Vitest | retenue (15 déc.) |
| D-02 | Stack de l'extension | TypeScript + esbuild, API `chrome.*`, sans framework | retenue (15 déc.) |
| D-03 | Authentification | JWT signé par l'API, 30 jours prolongés à l'usage, `Authorization: Bearer` | retenue (15 déc.), durée portée de 2 h à 30 jours le 16 déc. |
| D-04 | Contenu extrait | `cards.content`, 1 à 100 000 caractères | retenue, dans le schéma fusionné (A-00) |
| D-05 | Posts de réseaux sociaux | `kind = 'post'` ; `linkedin.com`, `facebook.com` bloqués | retenue, dans le schéma fusionné (A-00) |
| D-06 | Format de sortie du LLM | JSON `{ title, sections[] }`, Markdown | retenue (15 déc.) |
| — | Suppression d'une carte source | La génération est gardée, la carte quitte ses sources | décidée par Tom (15 déc.) |

| ID | Livrable | État |
| --- | --- | --- |
| E-01 | Specs : [auth](../specs/auth.md), [cartes](../specs/cartes.md), [catégories](../specs/categories.md), [génération](../specs/generation.md), [clé API](../specs/cle-api.md), [extraction](../specs/extraction.md), [popup](../specs/popup.md), [whiteboard](../specs/whiteboard.md) | écrites, à relire par l'autre piste |
| E-02 | Contrat d'API : [api.md](../api.md) | écrit, à relire par la piste B |
| E-03 | [config/llm.md](../config/llm.md), `scripts/test-llm-keys.mjs` | outillage prêt ; clés et essai à faire par chacun |

## D-01 · Stack de l'API

- **Proposition** : Node 22 LTS, TypeScript, **Fastify** (avec `app.inject()` pour tester les routes sans ouvrir de port), **zod** pour valider chaque corps de requête, **`pg`** (node-postgres) avec requêtes paramétrées `$1, $2…`, **Vitest** pour les tests.
- **Pas d'ORM à migrations** : le schéma vient uniquement de `db/init/`, et `veille_api` n'a pas le droit de créer ou de modifier une table. Un ORM qui génère ses propres migrations contredirait cette règle.
- **Arguments pour l'oral** : requêtes paramétrées visibles dans le code (protection contre l'injection SQL) ; transaction écrite explicitement avec `BEGIN` / `COMMIT` / `ROLLBACK` sur un même client du pool, ce qui rend A-06 facile à expliquer.
- Reportée dans AGENTS.md.

## D-02 · Stack de l'extension

- **Proposition** : TypeScript compilé par **esbuild** (un script `npm run build` qui produit `extension/dist/`), API **`chrome.*` à promesses** (Chrome et Firefox récents la comprennent toutes les deux), **aucun framework d'interface**.
- **Dépendances** : `@mozilla/readability` pour extraire le texte principal d'un article (B-03) ; DOMPurify seulement si l'on affiche du Markdown rendu (B-09).
- **Manifest V3 unique** pour les deux navigateurs : `background.service_worker` (Chrome) et `background.scripts` (Firefox), `browser_specific_settings.gecko.id`.

## D-03 · Authentification

- **Proposition** : à la connexion, l'API renvoie un **JWT signé en HS256** avec `JWT_SECRET` (dans `.env`), valable **2 heures**, qui contient seulement l'identifiant de l'utilisateur (`sub`). L'extension le conserve dans `chrome.storage.local` et l'envoie dans `Authorization: Bearer <jeton>`.
- **Pas de table de sessions** : la déconnexion supprime le jeton côté extension.
- **Mots de passe** : hachés avec **argon2id** (paquet `argon2`) ; longueur minimale 8 caractères.
- **Limite à assumer à l'oral** : un jeton volé reste valable jusqu'à son expiration. La durée courte limite le risque.

## D-04 · Conserver le contenu extrait

- **Choix intégré au schéma** : `cards.content text NOT NULL` avec `CHECK (char_length(content) BETWEEN 1 AND 100000)`, rempli par l'extension à l'enregistrement.
- **Raison** : la génération multi-cartes doit pouvoir travailler plus tard, sans que l'API relise la page (impossible pour un post X ou Instagram, ou une page derrière une connexion).
- **Conséquence** : l'API refuse un contenu de plus de 100 000 caractères avec un 413, avant même d'écrire (la contrainte SQL reste le dernier rempart).

## D-05 · Type des posts et domaines bloqués

- **Choix intégré au schéma** : `cards.kind` accepte `article`, `documentation`, `video` et `post`. Le type est détecté par l'extension et corrigeable par l'utilisateur.
- **Domaines bloqués initiaux** (`db/init/02-seed.sql`) : `linkedin.com` et `facebook.com`, à confirmer. Un sous-domaine est aussi bloqué (`fr.linkedin.com`), mais pas un domaine qui se termine seulement par le même texte (`notlinkedin.com`). Ce contrôle est fait par l'API (A-03).
- Sites et types pris en charge : [extraction.md](../specs/extraction.md).

## D-06 · Format de sortie du LLM

- **Proposition** : le LLM doit renvoyer uniquement ce JSON, contenu des sections en Markdown :

  ```json
  { "title": "…", "sections": [ { "title": "…", "content": "…" } ] }
  ```

- **Résumé** : 2 à 5 sections courtes. **Cours** : sections « Objectifs », « Notions », « Exemples », « Points à retenir » (4 à 8 sections au total).
- **Validation** par l'API avec zod : titre non vide, 1 à 12 sections, titres et contenus non vides. Une réponse non conforme compte comme un échec du fournisseur, et l'API passe au suivant (A-05).
- Documenté dans [generation.md](../specs/generation.md) et [config/llm.md](../config/llm.md).

## Notes et décisions

- 15 décembre : le projet repart de zéro. Le backlog supposait la base déjà créée ; la tâche A-00 a été ajoutée pour la recréer.
- Les propositions ci-dessus reprennent celles du backlog, précisées là où il fallait trancher (durée du JWT, argon2id, nombre de sections, domaines bloqués). Retenues le 15 décembre pour démarrer, à la demande de Tom.
- 15 décembre, Tom : supprimer une carte garde les résumés et cours qui la citent (déjà le comportement du schéma).
- Choix faits en écrivant le contrat d'API : une ressource d'un autre utilisateur renvoie 404 comme une ressource absente ; `GET /cards` ne renvoie pas le contenu (liste légère), `GET /cards/:id` le renvoie ; le 409 `CARD_EXISTS` donne l'identifiant de la carte existante pour que le popup puisse l'ouvrir ; pas de CORS (l'extension passe par `host_permissions`).
- Génération : budget de 40 000 caractères de contenu, partagé entre les cartes, plutôt qu'un refus 413, pour qu'un long article reste résumable avec les offres gratuites.

## Reste à faire / validations à reprendre

- [ ] Choisir qui prend la piste A et la piste B ; le noter dans le backlog et dans CURRENTS.md.
- [ ] Relecture croisée : la piste B relit `api.md` et les specs de la piste A, la piste A relit `extraction.md`, `popup.md` et `whiteboard.md`.
- [ ] E-03 : chacun crée ses clés Gemini, OpenRouter et Groq dans son `.env` et lance `node scripts/test-llm-keys.mjs` ; le pilote A note les quotas et compare les trois fournisseurs dans [config/llm.md](../config/llm.md).

## Preuves de recette

- 15 décembre, environnement Linux de l'agent : `node scripts/test-llm-keys.mjs` contre un faux serveur local → fournisseur qui répond au format D-06 marqué ✓, fournisseur qui répond 429 marqué ✗, fournisseur sans clé ignoré, code de sortie 1. Sans clé du tout : les trois sont ignorés, code 0.
