---
statut: en cours       # relecture par la piste A, puis essai sur de vraies pages
backlog: B-04
responsable: Tom (piste B)
branche: B-04-popup-enregistrer (travail fait sur claude/project-thread-r35lf4)
---

# B-04 - Popup « Enregistrer »

## Objectif

Depuis le popup, enregistrer la page courante en carte en un clic : extraction, type modifiable, catégorie facultative, puis `POST /cards`. C'est le premier maillon du MVP (lot 2).

## Dépendances

- B-02 (connexion) et B-03 (extraction) : fusionnées.
- A-03 (cartes) et A-04 (catégories) : fusionnées. Le popup a été vérifié contre la vraie API.

## Spécification liée

- [docs/specs/popup.md](../specs/popup.md) : **CA-2** (« Enregistré » et lien), **CA-3** (409, « Déjà enregistrée »), **CA-4** (domaine bloqué, page non prise en charge, serveur injoignable), **CA-8** (`textContent`).
- [docs/specs/cartes.md](../specs/cartes.md) : **CA-12** (états affichés par le popup).
- Routes : `POST /cards`, `GET /categories` de [api.md](../api.md).
- Hors périmètre : « Résumer » et « Cours » (B-08).

## Tests à écrire avant le développement

| Critère | Test (fichier et nom) | État |
| --- | --- | --- |
| popup CA-2, CA-3, CA-4 | `extension/tests/save-card.test.ts` | passe |
| popup CA-2 à CA-4, CA-8 dans le navigateur | `npm run check:chrome` (étapes « B-04 ») | passe sous Chromium, avec la fausse API et avec la vraie API |

## Notes et décisions

- **Extraction à l'ouverture du popup** : le titre et le type détectés s'affichent avant l'envoi, et le type se corrige dans une liste. Si la page n'est pas prise en charge, seul le message s'affiche, sans bouton « Enregistrer » et sans appel à `/cards`.
- **Lien vers la carte** : `whiteboard.html?card=<id>`, ouvert dans un nouvel onglet. B-05 devra lire ce paramètre pour mettre la carte en évidence ; pour l'instant, le lien ouvre le whiteboard.
- **409** : ce n'est pas une erreur pour le popup. `details.card_id` donne la carte existante.
- **Messages** : 422 → « Ce site est bloqué : son contenu ne peut pas être enregistré. » ; page non prise en charge → « Page non prise en charge : impossible d'en lire le contenu. » ; 413 → « Page trop volumineuse pour être enregistrée. » ; 404 (catégorie supprimée entre-temps) → « La catégorie choisie n'existe plus. Rouvrez le popup. »
- **Paramètre `?tabId=`** : le popup vise l'onglet actif ; le contrôle automatique lui passe l'onglet à lire, car Playwright ne peut pas cliquer sur l'icône de l'extension.
- **Popup plus léger** : la vérification d'URL et les types sont dans `page-support.ts`. Le popup n'embarque plus Readability (10 Ko au lieu de 100 Ko), qui ne se charge que dans l'onglet.
- **Bug corrigé au passage (B-02)** : `.stack { display: flex }` l'emportait sur l'attribut `hidden`, donc le formulaire d'inscription restait affiché sous celui de connexion. Correctif : `[hidden] { display: none !important; }`, et le contrôle Chromium vérifie maintenant que le formulaire d'inscription est caché.
- **À trancher par le binôme (contrat)** : `content` peut faire 100 000 caractères, mais un corps est limité à 256 Ko. Une page en chinois ou en japonais (3 octets par caractère en UTF-8) dépasse 256 Ko bien avant 100 000 caractères : vérifié avec la vraie API, 100 000 caractères chinois donnent un 413. Le popup affiche alors « Page trop volumineuse ». Pistes : relever la limite du corps à 512 Ko, ou tronquer côté extension selon la taille en octets.

## Reste à faire / validations à reprendre

- [ ] Essai sur de vraies pages, dans Chrome et Firefox : article, MDN, vidéo YouTube, post X, post Instagram, page LinkedIn (422), `chrome://extensions` et un PDF (non pris en charge). Reprend la validation laissée ouverte dans [B-03](B-03-extraction.md).
- [ ] Décision du binôme sur la limite de 256 Ko (voir plus haut).
- [ ] Relecture par la piste A.

## Preuves de recette

Contrôle du 15 décembre 2026, environnement Linux de l'agent (Node 22.23, Chromium de Playwright 1.63, PostgreSQL 16 local initialisé avec `db/init/`, sans Docker) :

- `npm test` : 101 tests passent (dont 11 pour B-04). `npm run typecheck` : aucune erreur.
- `npm run check:chrome` : 22 contrôles passent avec la fausse API, et les mêmes 22 avec la vraie API (`MINDBOARD_REAL_API=1`). Pour B-04 : titre et type détectés, catégories proposées, « Enregistré », carte en base avec l'URL sans fragment, le type et la catégorie choisis et le contenu extrait, « Déjà enregistrée » avec la même carte, PDF refusé sans appel.
- Vraie API appelée directement : `fr.linkedin.com` → 422 `DOMAIN_BLOCKED`.
- `npm run lint:firefox` : 0 erreur, 4 avertissements déjà connus (B-01, B-03).
- Tests de l'API (`api/`, `npm test`) : 142 passent sur ce PostgreSQL local. Ils supposent un classement alphabétique des noms (`é` avant `Z`) : la base doit avoir une collation du type `en_US.utf8`, ce qui est le cas de l'image Docker `postgres:17`, mais pas d'un PostgreSQL initialisé en `C.UTF-8`.
