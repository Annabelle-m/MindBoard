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

[interface.md](../specs/interface.md), CA-1 à CA-11, et [docs/design/](../design/DESIGN.md). Les écarts avec le design et leur raison sont dans la spec. Aucune route ajoutée.

## Tests à écrire avant le développement

| Critère | Test | État |
| --- | --- | --- |
| CA-3, CA-5 à CA-8, CA-11 | `extension/tests/articles.test.ts` | passe |
| CA-1, CA-2, CA-10, CA-11 | `extension/tests/shell.test.ts` (écrit après la navigation) | passe |
| CA-1 à CA-11 dans le navigateur | `npm run check:chrome` (étapes « B-12 ») | passe |

## Notes et décisions

- **Navigation écrite une fois** (`src/lib/shell.ts`) et affichée par chaque page : un lien ajouté apparaît partout. Sur le whiteboard, elle est réduite à ses icônes pour laisser de la place aux cartes.
- **Une seule ligne d'article** (`src/lib/article-row.ts`) pour l'accueil et la bibliothèque.
- **Recherche et filtres dans le navigateur** : la page a déjà toutes les cartes, sans leur contenu. La recherche dans le contenu reste l'idée I-02.
- **Catégories favorites dans `chrome.storage.local`**, par compte : c'est un réglage d'affichage. Elles ne suivent pas l'utilisateur sur un autre navigateur.
- **Génération depuis l'accueil** : elle tourne dans la page. Si on ferme l'onglet, l'API termine et enregistre le résultat, mais le message n'est pas affiché.
- **Couleurs assombries pour le texte** : deux couples du design étaient trop peu contrastés (voir la spec).
- **Aucune police téléchargée** : Inter est utilisée si elle est installée, sinon la police du système.

Améliorations proposées au backlog :

- **État des cartes dans `GET /cards`** : l'API ne dit pas quelles cartes ont un résumé ou un cours. L'extension envoie donc une requête par carte, ce qui ralentira avec plusieurs centaines de cartes. Une jointure SQL côté API réglerait la question.
- **Modification du profil** : demande une route `PATCH /me`.

## Reste à faire / validations à reprendre

- [ ] Ajouter B-12 au backlog (binôme).
- [ ] **Validation visuelle par le binôme** : Accueil, Bibliothèque, Whiteboard, Paramètres, lecture d'un cours, popup ; en grand, puis sous 1 100 px et sous 700 px de large. Aucune capture n'a été faite par l'agent.
- [ ] Essai dans Firefox.
- [ ] Relecture par Tom.
- [ ] À la fusion, avec l'accord du binôme : mettre à jour `docs/CURRENTS.md`.

Bug déjà présent sur `main`, dans le contrôle B-11 de `check-chrome.mjs` :

- Observé : avec la vraie API, « B-11 CA-7 clé enregistrée » échoue (3 fois sur 3 sur `main`). Le script lit la clé juste après le clic, avant la fin de l'enregistrement. L'extension elle-même fonctionne.
- Attendu : le script attend « Clé enregistrée. » avant de lire la clé.
- Contrôle : `MINDBOARD_REAL_API=1 npm run check:chrome` passe entièrement. Vérifié avec cette correction dans une copie temporaire.

## Preuves de recette

Contrôle du 15 décembre 2026, macOS, Node 26, Chromium de Playwright :

- `npm test` : 184 tests passent (153 avant la tâche). `npm run typecheck` sans erreur. `npm run lint:firefox` : 0 erreur, 5 avertissements, comme sur `main`.
- `npm run check:chrome`, fausse API : 74 contrôles sur 74, dont 12 pour B-12 et tous ceux de B-01 à B-11.
- Même parcours avec la vraie API (base de test, faux LLM) : 73 sur 74, le seul échec étant le bug ci-dessus.
