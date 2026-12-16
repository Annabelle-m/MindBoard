# Spec · Interface et design

> Pilote : piste B. Tâche : B-12. Design : [docs/design/](../design/DESIGN.md), et surtout les [maquettes](../design/maquettes/), qui priment sur le texte pour l'apparence. Specs liées : [whiteboard](whiteboard.md), [popup](popup.md), [génération](generation.md).

## Comportement

Toutes les pages de l'extension suivent le design : mêmes couleurs, mêmes composants, et une navigation latérale commune : Accueil, Bibliothèque et Whiteboard en haut ; en bas, Paramètres juste au-dessus du compte, puis « Déconnexion ».

- **Connexion** (`login.html`) : connexion et inscription ; c'est là que mène « Déconnexion » depuis une page ([auth](auth.md), CA-24).
- **Accueil** (`home.html`) : salutation, recherche, **fil d'attente** (cartes sans résumé ni cours), [recommandations](recommandations.md) et trois catégories favorites.
- **Bibliothèque** (`library.html`) : toutes les cartes rangées dans un encart par catégorie, sur 3 colonnes, ou en liste ; recherche, filtres et tri.
- **Paramètres** (`options.html`) : à gauche, les catégories ; à droite, le choix de l'IA (service gratuit ou clé personnelle), puis l'état du serveur.
- **Mon profil** (`profile.html`) : informations du compte, qu'on peut modifier, changement de mot de passe, [centres d'intérêt](recommandations.md) et suppression du compte.

Chaque champ de mot de passe de l'extension a un bouton « œil » qui l'affiche ou le masque.
- **Whiteboard**, **lecture d'un résumé ou d'un cours** et **popup** : comportement inchangé, nouveau style.

Routes : `/me`, `/cards`, `/categories` et `/generations`, dont `PATCH /me` et `DELETE /me` ajoutées par [A-08](../tasks/A-08-profil.md).

## Écarts avec le design

| Design | Choix | Raison |
| --- | --- | --- |
| Actions « Court » et « Résumé » | « Résumé » et « Cours » | ce sont les deux types que l'API sait produire |
| Pas de whiteboard | conservé, dans la navigation | fonctionnalité centrale du projet |
| Flashcards, Révisions, Notion, notifications, photo, type de compte | non affichés | l'API ne les gère pas, et le design interdit les états simulés |
| Langue, thème, format par défaut | non affichés | aucun de ces réglages n'existe |
| Second tag d'un article (« React », « LLM »…) | type de la carte (Article, Vidéo…) | les tags n'existent pas |
| Photo en miniature | image annoncée par la page (ou miniature YouTube), sinon dessin à la couleur de la catégorie | choix d'Annabelle le 15 décembre : l'image est chargée depuis son site, sans lui dire d'où vient la demande |
| Icône de catégorie | automatique selon le nom, choisie dans une galerie, ou aucune ; choix gardé par le navigateur | la base n'enregistre que le nom et la couleur |
| Orange des boutons (environ `#D95204`) | `#CF4A04` | texte blanc lisible : contraste de 4,53 au lieu de 4,07 (minimum : 4,5) |
| Orange du texte (environ `#C23F06`) | `#B83C08` | contraste de 4,71 au lieu de 4,34 sur le fond pêche |

## Critères d'acceptation

- **CA-1** La navigation a le même ordre sur toutes les pages (popup exclu) : Accueil, Bibliothèque, Mes Favoris ([favoris](favoris.md), CA-13), Whiteboard, puis, en bas, **Paramètres juste au-dessus du compte**. Elle signale la page courante (`aria-current`) et affiche le nom et l'email du compte ; « Déconnexion » efface le jeton. Paramètres reste visible sans session : la page contient l'adresse de l'API.
- **CA-2** Sans jeton, Accueil et Bibliothèque invitent à se connecter depuis le popup et n'affichent aucune donnée.
- **CA-3** Le fil d'attente contient exactement les cartes sans résumé ni cours, les plus récentes d'abord. L'accueil en montre 3, puis « Voir tout » mène à la bibliothèque filtrée.
- **CA-4** « Résumé » ou « Cours » dans le fil : attente affichée, boutons de la ligne désactivés, un seul envoi. Succès → la carte quitte le fil et un lien ouvre le résultat. Échec → message, et la carte reste avec ses boutons réactivés.
- **CA-5** L'utilisateur choisit et ordonne jusqu'à trois catégories favorites, toutes différentes. Le choix est propre à son compte et conservé dans le navigateur. Sans choix, ou si une favorite a été supprimée, les premières catégories par nom complètent.
- **CA-6** Les catégories de l'accueil ont le même affichage que dans la bibliothèque (CA-21, CA-22) : 3 colonnes, nom, nombre d'articles, crayon pour renommer et tous les articles, les plus récents d'abord. L'accueil ne montre que les catégories choisies (CA-5).
- **CA-31** Fil d'attente : un article sans catégorie ne peut donner ni cours ni résumé. Sa ligne propose une liste des catégories, avec icône et couleur, où l'on peut aussi en créer une. Choisir active les boutons **sans rien enregistrer** ; l'article est rangé au clic sur « Cours » ou « Résumé ». Fermer le choix du niveau n'enregistre rien.
- **CA-32** Partout où l'on valide ou annule, le bouton qui valide (« Enregistrer », « Créer »…) est à gauche, « Annuler » à droite, et les deux ont la même taille.
- **CA-35** Les fenêtres (mot de passe, catégorie, niveau, ajout d'article…) sont centrées dans la zone de contenu, sans compter la navigation.
- **CA-33** Paramètres, « Apparence » : un interrupteur passe du mode clair (par défaut) au mode sombre. L'effet est immédiat, y compris dans les autres onglets de l'extension et dans le popup. Le choix est conservé par le navigateur, sans compte, et appliqué avant l'affichage de la page.
- **CA-34** Paramètres, « Serveur » : encart visible pour un administrateur seulement. Exception : si le serveur ne répond pas, il reste visible quand le dernier compte vu dans les paramètres était admin, pour corriger l'adresse.
- **CA-30** Bibliothèque : les catégories sont des pastilles avec leur nombre d'articles. En choisir une montre ses articles en grandes cartes ; le nom d'un encart y mène aussi. « Aucun article trouvé » propose « Tout afficher », qui retire recherche et filtres.
- **CA-29** Chaque article montre l'image de sa page : miniature déduite de l'adresse pour YouTube, sinon `og:image` ou `twitter:image`, relevée à l'enregistrement et gardée par le navigateur. Adresses https seulement, sans référent, chargées au défilement. Sans image, ou si elle ne se charge plus, le dessin à la couleur de la catégorie reste.
- **CA-28** « Nouvelle catégorie », dans la bibliothèque : un nom suffit (icône déduite du nom, première couleur libre). Entrée ou « Créer » enregistre, Échap ou « Annuler » referme. L'encart apparaît sans rechargement ; nom déjà pris → message, le champ reste ouvert.
- **CA-27** Le menu « ⋮ » d'un article (accueil et bibliothèque) propose « Déplacer vers », qui déplie au clic toutes les catégories et « Sans catégorie » ; celle de l'article est cochée. Un clic sur une catégorie déplace l'article sans rechargement et le confirme ; en cas d'échec, message et article inchangé.
- **CA-26** Icône d'une catégorie : « Automatique » (déduite des mots du nom, dossier sinon), « Aucune », ou une icône de la galerie, au choix dans Paramètres, à la création comme à la modification. Le choix est propre au compte, conservé dans le navigateur, et s'applique à l'accueil, à la bibliothèque et aux paramètres.
- **CA-25** Paramètres : créer une catégorie ne demande que son nom (icône déduite du nom, première couleur libre). Un clic sur une ligne ouvre sa personnalisation (nom, couleur, icône), avec un aperçu en direct ; la corbeille la supprime après confirmation. L'IA utilisée porte la mention « Utilisé » ; les champs de la clé personnelle sont repliés. L'état du serveur (« Connecté » ou « Injoignable ») est toujours visible ; l'URL de l'API, configurable, est repliée et se déplie si le serveur est injoignable.
- **CA-24** La recherche et « Ajouter un article » sont à droite d'une même barre, en haut de toutes les pages (connexion exclue), avec le titre de la page à gauche ; la barre reste visible quand la page défile. Dans la bibliothèque, la recherche filtre directement ; ailleurs, Entrée ouvre la bibliothèque avec la recherche. Sur une fenêtre de moins de 700 px, la barre défile avec la page.
- **CA-23** Sur l'accueil, le fil d'attente prend toute la largeur de la page, quelle que soit la taille de la fenêtre.
- **CA-7** La recherche ignore majuscules et accents et porte sur le titre, le domaine et la catégorie. Elle se combine avec les filtres (catégorie ou non rangées ; en attente, résumé, cours) et le tri (récentes, anciennes, titre).
- **CA-8** Chaque ligne affiche titre, domaine, date relative (« Aujourd'hui », « Hier », « Il y a 3 jours »), type, catégorie et état : « En attente », « Résumé », « Cours ». Les deux derniers ouvrent la génération la plus récente de ce type.
- **CA-9** Supprimer depuis la bibliothèque demande une confirmation ; la ligne disparaît sans rechargement.
- **CA-10** Messages distincts : chargement, aucune carte, aucun résultat, erreur de l'API. Une panne du serveur n'est pas présentée comme une session expirée.
- **CA-12** « Ajouter un article » : l'utilisateur saisit une adresse (`https://` ajouté si besoin). Le navigateur demande l'accès à ce site, la page est ouverte en arrière-plan, lue, enregistrée, puis son onglet est fermé et l'accès rendu, même en cas d'échec. Refus, page illisible, site bloqué et doublon ont chacun leur message.
- **CA-13** La bibliothèque s'affiche par catégorie (par défaut) ou en liste ; le choix est conservé.
- **CA-21** Vue par catégorie : 3 colonnes (2 puis 1 sur une petite fenêtre), un encart par catégorie dans l'ordre alphabétique, avec son nom, son nombre d'articles et **tous** ses articles, puis « Sans catégorie ». Sans recherche ni filtre, une catégorie vide garde son encart ; sinon, seuls les encarts qui ont un résultat s'affichent.
- **CA-22** Le crayon d'un encart remplace le nom par un champ : Entrée ou ✓ enregistre, Échap ou ✕ annule. Nom déjà pris ou invalide → message, le champ reste ouvert. Succès → encart et filtre à jour sans rechargement. « Sans catégorie » n'a pas de crayon.
- **CA-14** Paramètres : créer, renommer, recolorer et supprimer une catégorie, avec confirmation avant la suppression.
- **CA-15** Mon profil affiche le prénom, le nom, l'email et la date d'inscription du compte connecté, dans des champs préremplis.
- **CA-16** « Enregistrer » n'envoie que les champs modifiés. Changer l'email fait apparaître « Mot de passe actuel », obligatoire ; remettre l'email d'origine le masque. Succès : message « Modifications enregistrées. », champs et navigation à jour (le nouveau nom apparaît dans le compte). « Annuler » remet les valeurs du compte.
- **CA-17** Erreurs de modification affichées sous le formulaire : mot de passe faux (403) → « Mot de passe actuel incorrect » ; email pris (409) → « Un compte existe déjà avec cet email » ; champ invalide (400) → « Champs à corriger : … ».
- **CA-18** Prénom et nom sont sur une même ligne, puis l'email, puis le mot de passe, masqué (l'extension ne le connaît pas). « Modifier » ouvre une fenêtre avec trois champs l'un sous l'autre : actuel, nouveau (8 caractères au moins) et confirmation. Une confirmation différente est refusée avant tout envoi ; les erreurs s'affichent dans la fenêtre. Succès : fenêtre fermée, champs vidés, message sur la page. « Annuler » ou Échap referme et vide les champs.
- **CA-19** « Supprimer mon compte » ouvre une fenêtre « Êtes-vous sûr de vouloir supprimer votre compte ? » avec « Oui » et « Non », et demande le mot de passe, exigé par l'API ; « Non » referme sans rien envoyer. Mot de passe faux : message, compte conservé. Succès : jeton et réglages locaux du compte effacés, puis « Votre compte a été supprimé. »
- **CA-20** Chaque champ de mot de passe (connexion et inscription du popup, profil, clé d'API des paramètres) a un bouton œil : masqué par défaut ; un clic l'affiche, un second le masque ; son nom accessible indique l'action (« Afficher le mot de passe », « Masquer le mot de passe ») et `aria-pressed` l'état. Le champ se remasque à l'envoi du formulaire.
- **CA-11** Tout texte venant d'une page est inséré avec `textContent` ; une URL qui n'est ni http ni https ne devient pas un lien.
