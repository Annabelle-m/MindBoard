---
statut: en cours       # relecture par Tom et validation visuelle par le binôme
backlog: B-12          # identifiant proposé, à ajouter au backlog par le binôme
responsable: Annabelle (avec Tom, piste B)
branche: B-12-design
---

# B-12 - Design de l'extension, Accueil et Bibliothèque

## Objectif

Donner la même apparence à toutes les pages de l'extension, et retrouver ses articles plus vite : ce qui reste à traiter sur l'accueil, tout le reste dans la bibliothèque.

## Dépendances

- B-04 à B-11 et A-07 : fusionnées.

## Spécification liée

[interface.md](../specs/interface.md), CA-1 à CA-15, et [docs/design/](../design/DESIGN.md), maquettes comprises. Les écarts avec le design et leur raison sont dans la spec. Aucune route ajoutée.

## Tests à écrire avant le développement

| Critère | Test | État |
| --- | --- | --- |
| CA-3, CA-5 à CA-8, CA-11 | `extension/tests/articles.test.ts` | passe |
| CA-1, CA-2, CA-10, CA-11 | `extension/tests/shell.test.ts` (écrit après la navigation) | passe |
| CA-12 | `extension/tests/add-article.test.ts` | passe |
| CA-1 à CA-15 dans le navigateur | `npm run check:chrome` (étapes « B-12 ») | passe |

## Notes et décisions

- **Navigation écrite une fois** (`src/lib/shell.ts`) et affichée par chaque page : un lien ajouté apparaît partout. Sur le whiteboard, elle est réduite à ses icônes pour laisser de la place aux cartes.
- **Une seule ligne d'article** (`src/lib/article-row.ts`) pour l'accueil et la bibliothèque.
- **Recherche et filtres dans le navigateur** : la page a déjà toutes les cartes, sans leur contenu. La recherche dans le contenu reste l'idée I-02.
- **Catégories favorites dans `chrome.storage.local`**, par compte : c'est un réglage d'affichage. Elles ne suivent pas l'utilisateur sur un autre navigateur.
- **Génération depuis l'accueil** : elle tourne dans la page. Si on ferme l'onglet, l'API termine et enregistre le résultat, mais le message n'est pas affiché.
- **Refait d'après les maquettes** (15 décembre) : la première version ne suivait que le texte du design et ne convenait pas à Annabelle.
- **« Ajouter un article »** : la page est ouverte dans un onglet en arrière-plan, pour être lue comme depuis le popup. L'accès au site est demandé à ce moment-là, puis rendu : l'extension ne garde aucun accès permanent.
- **Profil en lecture seule** : le modifier demande une route `PATCH /me` et le droit `UPDATE` sur `users`, que la recette vérifie justement comme interdit.
- **Miniatures dessinées**, sans image distante : charger l'image d'un site lui signalerait chaque ouverture de la bibliothèque.
- **Fausse API** : elle réattribuait le numéro d'une carte supprimée ; ses numéros ne sont plus réutilisés.
- **Couleurs légèrement assombries** : deux couples des maquettes étaient trop peu contrastés (voir la spec).
- **Aucune police téléchargée** : Inter est utilisée si elle est installée, sinon la police du système.

Améliorations proposées au backlog :

- **État des cartes dans `GET /cards`** : l'API ne dit pas quelles cartes ont un résumé ou un cours. L'extension envoie donc une requête par carte, ce qui ralentira avec plusieurs centaines de cartes. Une jointure SQL côté API réglerait la question.
- **Modification du profil** : route `PATCH /me`, droit `UPDATE` limité à `first_name`, `last_name` et `email`, spec auth et recette à adapter.
- **Flashcards et révisions, Notion, notifications** : présentes sur les maquettes, sans rien côté API aujourd'hui.

## Reste à faire / validations à reprendre

- [ ] Ajouter B-12 au backlog (binôme).
- [ ] **Validation visuelle par le binôme** : Accueil, Bibliothèque, Whiteboard, Paramètres, Mon profil, lecture d'un cours, popup ; en grand, puis sous 1 100 px et sous 700 px de large. Aucune capture n'a été faite par l'agent.
- [ ] Essai dans Firefox, dont « Ajouter un article » sur un vrai site : la question du navigateur n'apparaît pas dans le contrôle automatique.
- [ ] Relecture par Tom.
- [ ] À la fusion, avec l'accord du binôme : mettre à jour `docs/CURRENTS.md`.

Bug déjà présent sur `main`, dans le contrôle B-11 de `check-chrome.mjs` :

- Observé : avec la vraie API, « B-11 CA-7 clé enregistrée » échoue (3 fois sur 3 sur `main`). Le script lit la clé juste après le clic, avant la fin de l'enregistrement. L'extension elle-même fonctionne.
- Attendu : le script attend « Clé enregistrée. » avant de lire la clé.
- Contrôle : `MINDBOARD_REAL_API=1 npm run check:chrome` passe entièrement. Vérifié avec cette correction dans une copie temporaire.

## Preuves de recette

Contrôle du 15 décembre 2026, macOS, Node 26, Chromium de Playwright :

- `npm test` : 208 tests passent (153 avant la tâche). `npm run typecheck` sans erreur. `npm run lint:firefox` : 0 erreur, 5 avertissements, comme sur `main`.
- `npm run check:chrome`, fausse API : 78 contrôles sur 78, dont 16 pour B-12 et tous ceux de B-01 à B-11.
- Même parcours avec la vraie API (base de test, faux LLM) : 77 sur 78, le seul échec étant le bug ci-dessus.
