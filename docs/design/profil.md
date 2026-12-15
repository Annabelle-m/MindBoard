# Page Mon profil

> Règles communes (couleurs, navigation, composants, états) : [DESIGN.md](DESIGN.md).

## Objectif

Gérer les informations personnelles sans mélanger les préférences
applicatives.

## Contenu

Titre : **Mon profil**\
Description : « Gérez vos informations personnelles et votre compte. »

Carte principale : - avatar circulaire ; - action caméra pour modifier
la photo ; - champ Prénom ; - champ Nom ; - champ Adresse e-mail ; -
information de type de compte, si applicable.

Actions en bas : - **Annuler** - **Enregistrer les modifications**

Règles : - Préremplir les champs avec les données du compte. - Valider
les champs côté client et côté serveur. - Signaler clairement les
erreurs sous le champ concerné. - Ne pas afficher un faux compte Pro si
le produit ne gère pas réellement les abonnements. - Demander une
confirmation si une modification d'e-mail nécessite une vérification.

## Critères d'acceptation UX

-   [ ] Les informations sont modifiables et validées.
-   [ ] L'utilisateur voit un retour après l'enregistrement.
-   [ ] Les préférences applicatives ne sont pas mélangées aux données
    personnelles.
