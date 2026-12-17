# Spec · Popup

> Pilote : piste B. Tâches : B-02, B-04, B-08. Specs liées : [auth](auth.md), [cartes](cartes.md), [extraction](extraction.md), [génération](generation.md).

## Comportement

Le popup agit sur la page courante.

- **Non connecté** : formulaires de connexion et d'inscription.
- **Connecté** : vignette, titre, domaine et type détectés ; une pastille par catégorie, facultative, et « Nouvelle » pour en créer une ; action principale « Enregistrer le lien » (la touche Entrée le fait aussi) ; panneau « Générer un résumé ou un cours », replié à l'ouverture, qui contient le type et les boutons « Résumé » et « Cours » ; bouton « ? » qui explique ces actions ; accès à l'accueil, à la bibliothèque, aux favoris et au whiteboard ; menu du compte (initiales) avec « Paramètres » et « Déconnexion ».
- « Résumer » et « Cours » enregistrent d'abord la page si elle ne l'est pas (ou réutilisent la carte existante en cas de 409), puis lancent la génération et l'ouvrent à la fin.

## Critères d'acceptation

- **CA-1** Sans jeton, seuls les formulaires sont affichés, sans accès aux options.
- **CA-2** « Enregistrer » sur une page nouvelle → message « Enregistré » et lien vers la carte.
- **CA-3** Page déjà enregistrée (409) → « Déjà enregistrée » avec lien vers la carte existante.
- **CA-4** Domaine bloqué (422) → message dédié ; page non prise en charge → message dédié, affiché comme une information et non une erreur, avec la consigne d'ouvrir une page web ; API injoignable → « Serveur injoignable, vérifiez qu'il est démarré puis réessayez ».
- **CA-5** « Résumer » sur une page non enregistrée → la carte est créée, puis la génération ; « Résumer » sur une page déjà enregistrée → aucune nouvelle carte.
- **CA-6** Pendant la génération, boutons désactivés et indicateur d'attente ; un deuxième clic n'envoie rien.
- **CA-7** 503 → « Les services d'IA sont indisponibles, réessayez plus tard ».
- **CA-9** (enregistrement rapide) À l'ouverture sur une page prise en charge, un seul clic sur « Enregistrer le lien » crée la carte avec le type détecté et sans catégorie ; la catégorie est proposée mais facultative (un second clic sur la pastille l'enlève) ; le type, « Résumé » et « Cours » sont repliés. Si le type ou la catégorie sont modifiés, le même bouton les applique. « Ranger dans » se trouve dans le menu déroulant « Générer un résumé ou un cours », replié à l'ouverture ; la catégorie choisie vaut aussi pour « Enregistrer le lien ».
- **CA-10** Après l'enregistrement, ou si la page est déjà enregistrée, le bouton laisse place à la confirmation et au lien « Voir ». Après un enregistrement, il ouvre le fil d'attente de l'accueil, sur cet article mis en évidence (`home.html?card=…`) ; pour une page déjà enregistrée, la bibliothèque (`library.html?card=…`). Catégorie, type, « Résumé » et « Cours » disparaissent : la génération se fait ensuite depuis l'accueil ou le whiteboard.
- **CA-11** Le bouton « ? » affiche une aide au survol, qui se referme quand la souris s'éloigne ; un clic (ou le clavier) la garde ouverte, un second la masque. Cette aide explique l'enregistrement, le type, la catégorie et la génération ; `aria-expanded` indique l'état.
- **CA-12** Le popup tient sans défilement dans 550 px de haut, panneau de génération déroulé ; la fenêtre du niveau (et de la longueur) y tient en entier, en moins de 450 px.
- **CA-13** L'aperçu montre l'image de la page (miniature d'une vidéo YouTube, sinon image annoncée par la page, en HTTPS) ; sans image, ou si elle ne se charge pas, l'icône du type.
- **CA-8** Tous les textes venant de la page ou de l'API sont insérés avec `textContent`.
