---
statut: en cours       # à faire | en cours | terminée
backlog: D-01, D-02, D-03, D-04, D-05, D-06
responsable: binôme (Tom et Annabelle)
branche: lot-0-cadrage
---

<!-- Fichier unique pour les décisions du lot 0, prévu par le backlog. Chaque décision est
« proposée » tant que les deux membres ne l'ont pas validée. Une fois validée, passer son état à
« validée », noter la date, et reporter les choix durables dans AGENTS.md (D-01, D-02, D-03). -->

# Lot 0 - Décisions de cadrage

## Objectif

Prendre ensemble les six décisions qui bloquent tout le reste, pour que la piste A (API et base) et la piste B (extension) puissent démarrer en parallèle. Le contrat d'API (E-02) s'écrit juste après, à partir de ces décisions.

## Dépendances

Aucune. Le projet repart de zéro le 15 décembre : la base n'existe plus. Sa création fait l'objet de la tâche [A-00](A-00-base-de-donnees.md), qui intègre directement D-04 et D-05 dans le schéma.

## Récapitulatif

| ID | Décision | Proposition | État |
| --- | --- | --- | --- |
| D-01 | Stack de l'API | Node 22, TypeScript, Fastify, zod, `pg`, Vitest | proposée |
| D-02 | Stack de l'extension | TypeScript + esbuild, API `chrome.*`, sans framework | proposée |
| D-03 | Authentification | JWT signé par l'API, 2 h, `Authorization: Bearer` | proposée |
| D-04 | Contenu extrait | `cards.content`, 1 à 100 000 caractères | intégrée au schéma (A-00), à valider |
| D-05 | Posts de réseaux sociaux | `kind = 'post'` ; domaines bloqués initiaux | intégrée au schéma (A-00), à valider |
| D-06 | Format de sortie du LLM | JSON `{ title, sections[] }`, Markdown | proposée |

## D-01 · Stack de l'API

- **Proposition** : Node 22 LTS, TypeScript, **Fastify** (avec `app.inject()` pour tester les routes sans ouvrir de port), **zod** pour valider chaque corps de requête, **`pg`** (node-postgres) avec requêtes paramétrées `$1, $2…`, **Vitest** pour les tests.
- **Pas d'ORM à migrations** : le schéma vient uniquement de `db/init/`, et `veille_api` n'a pas le droit de créer ou de modifier une table. Un ORM qui génère ses propres migrations contredirait cette règle.
- **Arguments pour l'oral** : requêtes paramétrées visibles dans le code (protection contre l'injection SQL) ; transaction écrite explicitement avec `BEGIN` / `COMMIT` / `ROLLBACK` sur un même client du pool, ce qui rend A-06 facile à expliquer.
- **À reporter dans AGENTS.md** une fois validée.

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
- **Reste à faire** : lister dans la spec `docs/specs/extraction.md` les sites et types de contenu pris en charge (piste B).

## D-06 · Format de sortie du LLM

- **Proposition** : le LLM doit renvoyer uniquement ce JSON, contenu des sections en Markdown :

  ```json
  { "title": "…", "sections": [ { "title": "…", "content": "…" } ] }
  ```

- **Résumé** : 2 à 5 sections courtes. **Cours** : sections « Objectifs », « Notions », « Exemples », « Points à retenir » (4 à 8 sections au total).
- **Validation** par l'API avec zod : titre non vide, 1 à 12 sections, titres et contenus non vides. Une réponse non conforme compte comme un échec du fournisseur, et l'API passe au suivant (A-05).
- **À documenter** dans `docs/specs/generation.md` et `docs/config/llm.md` (E-03).

## Notes et décisions

- 15 décembre : le projet repart de zéro. Le backlog supposait la base déjà créée ; la tâche A-00 a été ajoutée pour la recréer.
- Les propositions ci-dessus reprennent celles du backlog, précisées là où il fallait trancher (durée du JWT, argon2id, nombre de sections, domaines bloqués).

## Reste à faire / validations à reprendre

- [ ] Relire et valider à deux chaque décision, puis passer son état à « validée ».
- [ ] Reporter D-01, D-02 et D-03 dans AGENTS.md (section « Règles techniques durables »).
- [ ] Choisir qui prend la piste A et la piste B ; le noter dans le backlog et dans CURRENTS.md.
- [ ] Enchaîner sur E-02 (contrat d'API) et E-03 (clés LLM).

## Preuves de recette

Aucune : tâche de décision.
