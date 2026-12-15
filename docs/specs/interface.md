# Spec · Interface et design

> Pilote : piste B. Tâche : B-12. Design : [docs/design/](../design/DESIGN.md), et surtout les [maquettes](../design/maquettes/), qui priment sur le texte pour l'apparence. Specs liées : [whiteboard](whiteboard.md), [popup](popup.md), [génération](generation.md).

## Comportement

Toutes les pages de l'extension suivent le design : mêmes couleurs, mêmes composants, et une navigation latérale commune (Accueil, Bibliothèque, Whiteboard, Paramètres, puis le compte et « Déconnexion »).

- **Accueil** (`home.html`) : salutation, recherche, **fil d'attente** (cartes sans résumé ni cours) et trois catégories favorites.
- **Bibliothèque** (`library.html`) : toutes les cartes en liste, avec recherche, filtres et tri.
- **Paramètres** (`options.html`) : adresse de l'API, catégories et clé LLM, avec une navigation interne.
- **Mon profil** (`profile.html`) : informations du compte, en lecture seule.
- **Whiteboard**, **lecture d'un résumé ou d'un cours** et **popup** : comportement inchangé, nouveau style.

Aucune route n'est ajoutée à l'API : tout vient de `/me`, `/cards`, `/categories` et `/generations`.

## Écarts avec le design

| Design | Choix | Raison |
| --- | --- | --- |
| Actions « Court » et « Résumé » | « Résumé » et « Cours » | ce sont les deux types que l'API sait produire |
| Pas de whiteboard | conservé, dans la navigation | fonctionnalité centrale du projet |
| Flashcards, Révisions, Notion, notifications, photo, type de compte | non affichés | l'API ne les gère pas, et le design interdit les états simulés |
| Langue, thème, format par défaut | non affichés | aucun de ces réglages n'existe |
| Modification du profil | lecture seule | hors périmètre de la [spec auth](auth.md) ; `veille_api` n'a pas le droit de modifier `users`, et la recette le vérifie |
| Second tag d'un article (« React », « LLM »…) | type de la carte (Article, Vidéo…) | les tags n'existent pas |
| Photo en miniature | dessin à la couleur de la catégorie | une image distante signalerait la lecture au site |
| Icône de catégorie | déduite du nom, dossier sinon | la base n'enregistre que le nom et la couleur |
| Orange des boutons (environ `#D95204`) | `#CF4A04` | texte blanc lisible : contraste de 4,53 au lieu de 4,07 (minimum : 4,5) |
| Orange du texte (environ `#C23F06`) | `#B83C08` | contraste de 4,71 au lieu de 4,34 sur le fond pêche |

## Critères d'acceptation

- **CA-1** La navigation a le même ordre sur toutes les pages (popup exclu) et signale la page courante (`aria-current`). Elle affiche le nom et l'email du compte ; « Déconnexion » efface le jeton.
- **CA-2** Sans jeton, Accueil et Bibliothèque invitent à se connecter depuis le popup et n'affichent aucune donnée.
- **CA-3** Le fil d'attente contient exactement les cartes sans résumé ni cours, les plus récentes d'abord. L'accueil en montre 3, puis « Voir tout » mène à la bibliothèque filtrée.
- **CA-4** « Résumé » ou « Cours » dans le fil : attente affichée, boutons de la ligne désactivés, un seul envoi. Succès → la carte quitte le fil et un lien ouvre le résultat. Échec → message, et la carte reste avec ses boutons réactivés.
- **CA-5** L'utilisateur choisit et ordonne jusqu'à trois catégories favorites, toutes différentes. Le choix est propre à son compte et conservé dans le navigateur. Sans choix, ou si une favorite a été supprimée, les premières catégories par nom complètent.
- **CA-6** Une carte de catégorie affiche son nom, son nombre de cartes et les 2 plus récentes, et mène à la bibliothèque filtrée.
- **CA-7** La recherche ignore majuscules et accents et porte sur le titre, le domaine et la catégorie. Elle se combine avec les filtres (catégorie ou non rangées ; en attente, résumé, cours) et le tri (récentes, anciennes, titre).
- **CA-8** Chaque ligne affiche titre, domaine, date relative (« Aujourd'hui », « Hier », « Il y a 3 jours »), type, catégorie et état : « En attente », « Résumé », « Cours ». Les deux derniers ouvrent la génération la plus récente de ce type.
- **CA-9** Supprimer depuis la bibliothèque demande une confirmation ; la ligne disparaît sans rechargement.
- **CA-10** Messages distincts : chargement, aucune carte, aucun résultat, erreur de l'API. Une panne du serveur n'est pas présentée comme une session expirée.
- **CA-12** « Ajouter un article » : l'utilisateur saisit une adresse (`https://` ajouté si besoin). Le navigateur demande l'accès à ce site, la page est ouverte en arrière-plan, lue, enregistrée, puis son onglet est fermé et l'accès rendu, même en cas d'échec. Refus, page illisible, site bloqué et doublon ont chacun leur message.
- **CA-13** La bibliothèque s'affiche en liste ou en grille ; le choix est conservé.
- **CA-14** Paramètres : créer, renommer, recolorer et supprimer une catégorie, avec confirmation avant la suppression.
- **CA-15** Mon profil affiche le prénom, le nom, l'email et la date d'inscription du compte connecté.
- **CA-11** Tout texte venant d'une page est inséré avec `textContent` ; une URL qui n'est ni http ni https ne devient pas un lien.
