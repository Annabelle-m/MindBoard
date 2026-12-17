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
- **CA-10** « Ranger les cartes » place une colonne par catégorie (dans l'ordre alphabétique), puis les cartes non rangées, les plus récentes en haut, et enregistre les positions. « Annuler » remet l'ancienne disposition. Le bouton est mis en avant quand des cartes se recouvrent.
- **CA-12** « Comment ça marche ? » affiche un texte qui explique à quoi sert le whiteboard, en trois étapes (organiser, choisir, apprendre). Il s'ouvre tout seul à la première visite ; « J'ai compris » le referme, et le navigateur s'en souvient.
- **CA-14** Changer la catégorie dans le détail affiche, en haut à droite de l'écran, une confirmation « Modification effectuée » avec la nouvelle catégorie ; elle disparaît seule au bout de 5 secondes, ou avec sa croix. En cas d'échec, pas de confirmation : le message d'erreur habituel.
- **CA-13** Un crayon, en haut à droite de chaque carte, ouvre son détail dans le panneau de droite, et un second clic le referme ; un clic sur la carte l'ouvre aussi.
- **CA-11** Une carte montre l'image de son article ([interface](interface.md), CA-29). Le détail propose « Résumé » et « Cours » pour cette carte seule. Quand des cartes sont sélectionnées, « Résumer » et « Cours » apparaissent dans la barre du haut, et une barre flottante, au milieu de la fenêtre, permet de nommer et d'enregistrer la playlist.
- **CA-15** « Playlist » (barre du whiteboard) ouvre un lecteur dans la page : au centre l'élément en cours, une flèche à gauche et à droite pour passer au précédent ou au suivant (aussi avec les flèches du clavier), à droite la liste, en haut à droite une croix. La liste reprend les cartes sélectionnées dans l'ordre de leurs numéros, sinon celles du filtre affiché, colonne par colonne. On change l'ordre avec les flèches de la liste. L'ordre se garde en enregistrant la playlist (CA-19).
- **CA-16** Sans sélection, la playlist ne contient que les vidéos ; une case « Articles et autres » ajoute le reste. Avec une sélection, elle est cochée d'office. S'il n'y a aucune vidéo, tout est affiché. En contenu original, une vidéo YouTube ou PeerTube se lit dans le lecteur ; une autre carte montre le site d'origine dans le lecteur, après un bouton « Afficher le site » qui demande l'accès à ce site, une seule fois. Une adresse qui n'est pas du web n'est jamais ouverte.
- **CA-17** On choisit « Original », « Résumé » ou « Cours ». Pour un résumé ou un cours, le texte de l'IA déjà produit pour la carte seule est affiché ; sinon un bouton le génère. La présentation est celle de la page de lecture (étapes du cours, sections, corrigés repliés). Le Markdown est assaini avant affichage.
- **CA-18** YouTube refuse un lecteur sans origine (erreur 153) : au premier lancement, le navigateur demande l'accès à `www.youtube-nocookie.com`, puis l'extension joint l'origine à la requête du lecteur, pour l'onglet courant seulement et le temps de la playlist (`declarativeNetRequestWithHostAccess`). Accès refusé : un lien ouvre la vidéo sur YouTube. Pour afficher un site dans un cadre, ses en-têtes `X-Frame-Options` et `Content-Security-Policy` sont retirés, pour cet onglet, ces seuls sites et le temps de la playlist ; le cadre est isolé et ne peut pas emmener la page ailleurs.
- **CA-19** Une playlist s'enregistre sous un nom, avec son ordre, depuis la barre de sélection (nom puis « Enregistrer la playlist » : les cartes dans l'ordre des numéros) ou depuis le lecteur ; « Mes playlists » (sous les catégories du whiteboard, et dans le lecteur) la rouvre ou la supprime. Elle est gardée dans ce navigateur (pas en base) ; les cartes supprimées depuis en sont absentes.
- **CA-9** Tout texte venant d'une page ou du LLM est inséré avec `textContent`, ou en Markdown assaini par DOMPurify.
