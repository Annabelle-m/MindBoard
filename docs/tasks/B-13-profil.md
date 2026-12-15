---
statut: en cours       # à faire | en cours | terminée
backlog: B-13          # identifiant ajouté au backlog le 15 décembre
responsable: Annabelle (avec Tom, piste B)
branche: B-13-profil
---

# B-13 - Profil modifiable, navigation et mot de passe visible

## Objectif

Rendre la page Mon profil utile (corriger ses informations, changer son mot de passe, supprimer son compte), placer Paramètres juste au-dessus du compte dans la navigation, et permettre d'afficher ou de masquer chaque mot de passe saisi.

## Dépendances

- B-12 (design) : cette branche en part et la contient.
- [A-08](A-08-profil.md) : routes `PATCH /me` et `DELETE /me`. **Fusionnée avant celle-ci**, et chaque base existante doit recevoir ses `GRANT` (voir A-08), sinon la modification du profil répond 500.

## Spécification liée

[interface.md](../specs/interface.md) : CA-1 (navigation), CA-15 à CA-20. Routes de [api.md](../api.md).

## Tests écrits avant le développement

| Critère | Test | État |
| --- | --- | --- |
| CA-1, CA-16 (navigation) | `extension/tests/shell.test.ts` | passe |
| CA-16 à CA-19 (appels et messages) | `extension/tests/profile.test.ts` | passe |
| CA-20 | `extension/tests/password-field.test.ts` | passe |
| CA-1, CA-16 à CA-20 dans le navigateur | `npm run check:chrome` (étapes « B-13 ») | passe, fausse et vraie API |

## Notes et décisions

- **Paramètres reste visible sans session** : la page contient l'adresse de l'API, donc on doit pouvoir l'atteindre pour corriger une URL, même déconnecté. Seul le bloc compte et déconnexion dépend de la session.
- **Le mot de passe actuel n'apparaît que si l'email change** : changer son nom n'en demande pas, comme l'API (A-08). Remettre l'email d'origine masque le champ.
- **Mot de passe faux → 403, pas de déconnexion** : un 401 effacerait le jeton (CA-10 de B-02).
- **Suppression en deux temps** : un bouton, puis une confirmation qui explique ce qui sera effacé et demande le mot de passe. « Annuler » referme sans rien envoyer.
- **Après suppression** : le jeton et les catégories favorites de ce compte (stockées dans le navigateur) sont effacés, mais pas les réglages des autres comptes ni l'adresse de l'API.
- **Œil** (`lib/password-field.ts`) : le champ reste le même élément, il change seulement de type. Il est remasqué à l'envoi et à la réinitialisation de son formulaire, pour qu'un mot de passe ne reste pas affiché. Appliqué aux champs du popup (connexion, inscription), du profil et à la clé d'API des paramètres.
- **Navigation mise à jour sans rechargement** : la page profil prévient la navigation (`announceUserUpdated`) après une modification.
- **Hors périmètre** : la photo de profil du design (l'API ne gère pas les images) et « mot de passe oublié ».

## Reste à faire / validations à reprendre

- [ ] **Validation visuelle par le binôme** : Mon profil en grand, sous 1 100 px et sous 700 px de large ; navigation avec Paramètres au-dessus du compte ; œil dans le popup.
- [ ] Essai dans Firefox.
- [ ] Relecture par Tom.
- [ ] À la fusion, avec l'accord du binôme : mettre à jour `docs/CURRENTS.md`.
- [ ] `npm run check:chrome` avec la vraie API échoue encore sur « B-11 CA-7 clé enregistrée » (bug déjà noté dans B-12, hors de cette tâche).

## Preuves de recette

Contrôle du 15 décembre 2026, macOS, Node 26 :

- `npm test` : 231 tests passent ; `npm run typecheck` sans erreur.
- `npm run check:chrome` avec la fausse API : 94 contrôles passent, dont 16 étapes « B-13 » (navigation, œil sur 6 champs, modification, mot de passe faux, changement de mot de passe, suppression d'un compte jetable).
- Même contrôle avec la vraie API (base de test, faux fournisseur d'IA) : toutes les étapes « B-13 » passent ; seul échoue le bug de B-11 noté plus haut. Aucun mot de passe dans les journaux de l'API.
