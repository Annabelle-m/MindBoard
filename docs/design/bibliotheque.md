# Page Bibliothèque

> Règles communes (couleurs, navigation, composants, états) : [DESIGN.md](DESIGN.md).

## Objectif

Permettre de retrouver et filtrer facilement tous les articles déjà
traités.

## En-tête

-   Titre **Bibliothèque**.
-   Description : « Retrouvez tous vos articles transcrits et organisés
    par catégorie. »
-   Bouton **Ajouter un article**.

## Recherche et filtres

Une barre de recherche permet de rechercher un article ou un sujet.

Filtres principaux : - catégorie ; - type de traitement : **Résumé** ou
**Court** ; - tri : date la plus récente, date la plus ancienne, titre.

Proposer un contrôle liste/grille si les deux modes sont réellement
maintenus. Par défaut, privilégier la liste : elle facilite le balayage
visuel et la comparaison des titres.

Ne pas afficher tous les filtres avancés en permanence. Les filtres
secondaires peuvent être regroupés dans un panneau.

## Résultats

Afficher le nombre de résultats et une liste d'articles.

Chaque ligne affiche : - miniature ; - titre ; - domaine/source ; - date
; - catégorie ; - tag ou technologie secondaire si disponible ; - statut
de traitement : **Résumé** ou **Court** ; - nombre de flashcards ; -
menu contextuel.

Le nombre de flashcards est une métadonnée utile, mais doit rester
visuellement secondaire.

États à prévoir : - chargement (skeleton) ; - aucun article ; - aucun
résultat correspondant aux filtres ; - erreur de chargement ; -
pagination ou chargement progressif.

## Critères d'acceptation UX

-   [ ] L'utilisateur peut rechercher un article.
-   [ ] L'utilisateur peut filtrer par catégorie et type de traitement.
-   [ ] Le statut et le nombre de flashcards sont visibles sans ouvrir
    l'article.
-   [ ] L'affichage en liste reste lisible sur une largeur réduite.
