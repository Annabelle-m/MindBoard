# Page Accueil

> Règles communes (couleurs, navigation, composants, états) : [DESIGN.md](DESIGN.md).

## Objectif

L'accueil doit orienter rapidement l'utilisateur vers les articles à
traiter et ses catégories favorites. Ne pas en faire un tableau de bord
analytique.

## En-tête

-   Barre de recherche en haut.
-   Bouton **Ajouter un article**.
-   Cloche de notifications.
-   Message personnalisé : **Bonjour \[Prénom\] 👋**
-   Phrase courte : **Apprenez aujourd'hui. Retenez pour demain.**

Éviter les cartes « Sauvegardez / Résumez / Apprenez », les statistiques
de progression, les widgets « Ma révision du jour » et les encarts
d'intégrations.

## Fil d'attente

Un panneau intitulé **Fil d'attente** contient uniquement les liens
sauvegardés qui n'ont pas encore été traités.

Chaque ligne affiche : - miniature ou favicon/source ; - titre de la
page ; - domaine ; - date d'enregistrement ; - bouton **Court** ; -
bouton **Résumé** ; - menu contextuel.

Comportement : - « Court » déclenche la génération d'une synthèse
courte. - « Résumé » déclenche la génération d'un résumé plus
détaillé. - Pendant le traitement, afficher un état de chargement sur
l'action concernée. - Empêcher les doubles soumissions involontaires. -
En cas d'échec, afficher une erreur compréhensible et permettre de
réessayer. - Après succès, retirer l'article du fil d'attente et le
classer dans la bibliothèque/catégorie correspondante. - Afficher les
premiers éléments seulement (recommandation : 3), puis un lien **Voir
tout**.

État vide : \> Votre fil d'attente est vide. Enregistrez un article
depuis votre navigateur pour commencer.

## Catégories favorites

Section **Mes catégories** avec une action **Choisir mes catégories**.

-   L'utilisateur choisit exactement trois catégories favorites pour
    l'accueil.
-   Il peut modifier l'ordre et la sélection.
-   Les autres catégories restent accessibles dans la bibliothèque.
-   Afficher trois cartes en grille sur desktop.

Chaque carte de catégorie comprend : - icône et nom ; - nombre total
d'articles ; - deux ou trois articles récents ; - action **Voir tous les
articles**.

Les articles dans les cartes utilisent le composant compact ArticleRow
(voir [DESIGN.md, section 5](DESIGN.md#5-composant-articlerow)). Éviter les statistiques additionnelles.

## Critères d'acceptation UX

-   [ ] L'utilisateur comprend immédiatement quels articles restent à
    traiter.
-   [ ] Les actions Court et Résumé sont accessibles depuis chaque
    article en attente.
-   [ ] Les trois catégories favorites sont visibles et
    personnalisables.
-   [ ] Aucun bloc de statistiques ou d'intégrations décoratives
    n'encombre l'accueil.
