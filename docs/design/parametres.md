# Page Paramètres

> Règles communes (couleurs, navigation, composants, états) : [DESIGN.md](DESIGN.md).

## Objectif

Regrouper les préférences et intégrations dans un espace organisé, sans
présenter un long formulaire monolithique.

## Navigation secondaire

Sous-navigation interne : - Général - Catégories - Révisions -
Intégrations - Notifications

La sidebar principale reste inchangée.

## Général

-   Langue de l'interface.
-   Thème : clair, sombre, système.
-   Format de résumé par défaut : Court ou Résumé.

## Catégories

-   Liste des catégories personnalisées.
-   Création d'une catégorie.
-   Modification du nom, de la couleur et de l'icône.
-   Suppression avec confirmation.
-   Gestion des trois catégories favorites de l'accueil.

Ne pas supprimer automatiquement les articles lorsqu'une catégorie est
supprimée : demander à l'utilisateur de choisir une catégorie de
remplacement ou de les laisser sans catégorie.

## Révisions

-   Préférence de fréquence ou stratégie de répétition espacée.
-   Activation/désactivation des rappels.
-   Présenter les réglages avec une explication courte et
    compréhensible.

## Intégrations

Notion : - état connecté/non connecté ; - espace ou destination
sélectionnée ; - action **Gérer la connexion** ; - action de
déconnexion.

La synchronisation Notion est facultative. Expliquer ce qui est envoyé
et à quel moment. Ne jamais présenter la connexion comme active si elle
ne l'est pas réellement.

## Notifications

Préférences indépendantes : - article dont le traitement est terminé ; -
rappel de révision.

Les interrupteurs doivent refléter les préférences réellement
enregistrées.

## Critères d'acceptation UX

-   [ ] Les cinq rubriques sont faciles à trouver.
-   [ ] Les changements affichent leur état réel.
-   [ ] La connexion Notion peut être gérée sans rendre l'application
    dépendante de Notion.
