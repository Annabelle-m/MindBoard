# Spec · Whiteboard

> Pilote : piste B. Tâches : B-05, B-06, B-07, B-09, B-10. Specs liées : [cartes](cartes.md), [catégories](categories.md), [génération](generation.md).

## Comportement

Page de l'extension (`whiteboard.html`) qui affiche toutes les cartes de l'utilisateur à leur position, sur une surface plus grande que la fenêtre (défilement). Un panneau latéral liste les catégories (filtre, création, modification). Cliquer sur une carte ouvre son détail : lien vers la page, catégorie, liste de ses résumés et cours, suppression.

Mode sélection (B-10, priorité S) : on sélectionne plusieurs cartes, l'ordre de sélection est affiché (1, 2, 3…) et devient l'ordre des sources ; on choisit résumé ou cours.

## Critères d'acceptation

- **CA-1** Chaque carte apparaît à `(pos_x, pos_y)` avec titre, domaine, type et couleur de sa catégorie (gris si non rangée).
- **CA-2** Aucune carte → état vide qui explique comment enregistrer un premier lien.
- **CA-3** Glisser-déposer → `PATCH` au relâchement ; après rechargement, la carte est à sa nouvelle place. Un échec de l'API remet la carte à sa place d'origine avec un message.
- **CA-4** Filtrer par une catégorie n'affiche que ses cartes ; « Non rangées » n'affiche que les cartes sans catégorie.
- **CA-5** Créer, renommer, recolorer, supprimer une catégorie : le whiteboard se met à jour sans rechargement ; supprimer une catégorie laisse ses cartes, en gris.
- **CA-6** Supprimer une carte demande une confirmation, puis la retire de l'affichage.
- **CA-7** Le détail d'une carte liste ses résumés et cours ; un clic ouvre la vue de la génération.
- **CA-8** (B-10) Sélectionner les cartes C, A, B puis « Cours » → la génération a les sources dans l'ordre C, A, B.
- **CA-9** Tout texte venant d'une page ou du LLM est inséré avec `textContent`, ou en Markdown assaini par DOMPurify.
