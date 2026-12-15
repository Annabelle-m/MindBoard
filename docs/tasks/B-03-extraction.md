---
statut: en cours       # relecture par la piste A, puis essai sur de vraies pages
backlog: B-03
responsable: Tom (piste B)
branche: B-03-extraction (travail fait sur claude/project-thread-r35lf4)
---

# B-03 - Extraction du contenu

## Objectif

Lire la page courante (article, documentation, vidéo YouTube, post X ou Instagram) et en tirer `{ url, title, kind, content }` en texte brut, prêt à envoyer à `POST /cards`. C'est ce contenu qui servira ensuite aux résumés et aux cours.

## Dépendances

- B-01 (squelette) : fusionné. D-04 (`cards.content`, 100 000 caractères) et D-05 (`kind = 'post'`) : retenues.
- Aucune route de l'API : l'envoi de la carte est B-04.

## Spécification liée

[docs/specs/extraction.md](../specs/extraction.md), critères **CA-1** à **CA-7**. Contrat : `POST /cards` de [api.md](../api.md) (limites de `title` et `content`).

## Tests à écrire avant le développement

| Critère | Test (fichier et nom) | État |
| --- | --- | --- |
| CA-1 article | `extension/tests/extract.test.ts` « CA-1 » | passe |
| CA-2 documentation | `extension/tests/extract.test.ts` « CA-2 » + détection du type | passe |
| CA-3 YouTube | `extension/tests/extract.test.ts` « CA-3 » | passe |
| CA-4 post X | `extension/tests/extract.test.ts` « CA-4 » | passe |
| CA-5 troncature à 100 000 | `extension/tests/extract.test.ts` « CA-5 » | passe |
| CA-6 ni HTML, ni script, ni style | `extension/tests/extract.test.ts` « CA-6 » | passe |
| CA-7 pages non prises en charge, sans appel | `extension/tests/extract.test.ts`, `extension/tests/extract-tab.test.ts` | passe |
| Injection dans une vraie page | `npm run check:chrome` (étapes « B-03 ») | passe sous Chromium |

## Fichiers livrés

| Fichier | Rôle |
| --- | --- |
| `extension/src/lib/extract.ts` | `extract(document, url)`, fonction pure ; `detectKind`, `checkSupportedUrl` |
| `extension/src/content/extract-page.ts` | script injecté (bundle autonome `extract-page.js`) |
| `extension/src/lib/extract-tab.ts` | `extractTab(tab)` : vérifie l'URL, injecte, renvoie le résultat ; utilisé par le popup en B-04 |
| `extension/tests/fixtures/*.html` | pages de test : article, documentation, YouTube, post X, post Instagram |

## Notes et décisions

- **Pages de test reconstituées** : les fixtures sont des versions simplifiées écrites à la main à partir de la structure connue de chaque site (sélecteurs `ytd-watch-metadata`, `data-testid="tweetText"`…), pas des copies de vraies pages. YouTube, X et Instagram changent souvent leur balisage : l'essai sur de vraies pages ci-dessous est indispensable.
- **Détection « documentation »** : la spec dit « domaine ou chemin contenant `docs`, `developer`, `reference`, `api`, `man` ». J'ai lu « contenant » comme un mot entier du domaine ou du chemin (`docs.python.org`, `/api/`, `man7.org`, `man1`), sinon `manager.fr` ou `/apiculture` passeraient pour de la documentation.
- **Post X** : la page d'un post affiche aussi le post auquel il répond et les réponses. L'extraction prend l'article qui contient le lien horodaté vers l'identifiant du post de l'URL.
- **YouTube** : les éléments affichés passent avant les balises `meta`, car YouTube change de vidéo sans recharger la page et les `meta` peuvent rester celles de la vidéo précédente.
- **Instagram** : compte lu dans l'en-tête du post, légende dans le `h1` du post, sinon `og:description`. Titre « Post Instagram » si le compte est introuvable.
- **Paragraphes conservés** : un saut de ligne sépare les blocs (`p`, `li`, `h2`…), pour que le LLM garde la structure. Espaces multiples et lignes vides en série sont supprimés.
- **Troncature** : 100 000 unités au plus, sans couper un emoji en deux. Le texte respecte donc la limite que l'API la mesure en caractères ou en unités JavaScript. Le titre est limité à 300 (contrat).
- **Page non modifiée** : Readability modifie le document qu'on lui donne ; l'extraction travaille sur une copie. Vérifié dans Chromium.
- **Monde isolé** : la fonction injectée n'est pas visible des scripts de la page (vérifié dans Chromium).
- **`web-ext lint`** : deux nouveaux avertissements `UNSAFE_VAR_ASSIGNMENT` viennent de Readability (réaffectation du HTML de la copie de travail, jamais de la page affichée). Rien n'est inséré dans les pages de l'extension avec `innerHTML`.

## Reste à faire / validations à reprendre

- [ ] Essai sur de vraies pages, dans Chrome et Firefox, quand B-04 branchera `extractTab` au popup : un article de blog, une page de MDN, une vidéo YouTube (dont une ouverte après navigation interne), un post X qui répond à un autre, un post Instagram. Pour chaque page : type, titre et début du contenu attendus.
- [ ] Relecture par la piste A.

## Preuves de recette

Contrôle du 15 décembre 2026, environnement Linux de l'agent (Node 22.23, Chromium de Playwright 1.63) :

- `npm test` : 90 tests passent (dont 54 pour B-03). `npm run typecheck` : aucune erreur.
- `npm run check:chrome` : 16 contrôles passent, dont l'extraction d'un article injectée dans une vraie page, page inchangée après l'extraction, et fonction absente du monde de la page.
- `npm run lint:firefox` : 0 erreur, 4 avertissements (2 attendus depuis B-01, 2 dans Readability, expliqués plus haut).
