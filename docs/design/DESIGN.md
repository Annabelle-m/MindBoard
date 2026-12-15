# MindBoard --- Design System & UI Specification

> **Version:** 1.0\
> **Statut :** Référence UI/UX\
> **Produit :** Extension navigateur + application web de sauvegarde,
> synthèse et mémorisation d'articles.

------------------------------------------------------------------------

## Pages

Ce fichier contient les règles communes. Chaque page a son propre fichier :

- [Accueil](accueil.md)
- [Bibliothèque](bibliotheque.md)
- [Mon profil](profil.md)
- [Paramètres](parametres.md)

Maquettes, qui priment sur le texte pour l'apparence : [accueil](maquettes/accueil.png), [bibliothèque](maquettes/bibliotheque.png), [profil](maquettes/profil.png), [paramètres](maquettes/parametres.png). Ce que l'extension ne reprend pas, et pourquoi : [spec interface](../specs/interface.md).

------------------------------------------------------------------------

## 1. Vision produit

MindBoard aide l'utilisateur à transformer sa veille en connaissances
durables :

1.  Sauvegarder une page web depuis l'extension Chrome/Firefox.
2.  Retrouver ses articles dans une bibliothèque personnelle.
3.  Générer une version **Courte** ou un **Résumé**.
4.  Transformer le contenu en flashcards.
5.  Réviser les cartes au bon moment.
6.  Synchroniser facultativement les résumés vers Notion.

L'interface doit rendre ces actions évidentes sans surcharger
l'utilisateur. L'accueil répond principalement à deux questions :

-   **Quels articles dois-je traiter ?**
-   **Où retrouver les connaissances que j'ai déjà organisées ?**

------------------------------------------------------------------------

## 2. Principes UX

### 2.1 Hiérarchie et sobriété

-   Une action principale clairement identifiable par écran.
-   Limiter les informations affichées simultanément.
-   Utiliser des titres courts et des libellés explicites.
-   Réserver les couleurs fortes aux actions, états actifs et
    informations importantes.
-   Préférer des listes lisibles aux tableaux denses.
-   Ne pas afficher de statistiques décoratives sur l'accueil.

### 2.2 Cohérence

-   La navigation latérale reste identique sur toutes les pages.
-   Les composants ArticleRow, boutons, champs, badges et menus
    partagent les mêmes styles.
-   Les couleurs des catégories servent de repères visuels, sans dominer
    l'interface.
-   Les actions destructives sont séparées des actions courantes et
    demandent confirmation.

### 2.3 Contrôle utilisateur

-   La génération d'un résumé ou d'une version courte se déclenche à la
    demande.
-   L'utilisateur peut choisir les catégories favorites affichées sur
    l'accueil.
-   Notion est une intégration facultative : MindBoard doit fonctionner
    sans compte Notion.
-   Les résumés et flashcards doivent pouvoir être relus et modifiés.

------------------------------------------------------------------------

## 3. Identité visuelle

### 3.1 Direction artistique

**Style :** SaaS éditorial, chaleureux, épuré et professionnel.\
**Ambiance :** calme, studieuse, accessible, sans effet « dashboard IA
générique ».\
**Fond :** crème très clair.\
**Accent :** orange terracotta doux.\
**Surfaces :** cartes blanches, bordures discrètes, ombres légères.\
**Typographie :** sans-serif moderne, par exemple Inter ou Geist.

Éviter : - les dégradés saturés ; - les grandes décorations qui gênent
la lecture ; - les ombres fortes ; - l'accumulation de widgets et de
statistiques ; - les badges sur chaque élément lorsqu'ils n'apportent
pas d'information.

### 3.2 Palette

  -----------------------------------------------------------------------
  Rôle                    Couleur                 Usage
  ----------------------- ----------------------- -----------------------
  Accent principal        `#D97745`               CTA, liens actifs,
                                                  icônes importantes

  Accent foncé            `#B85E35`               Hover, texte d'accent

  Accent pâle             `#FBE9DC`               Fond des éléments
                                                  actifs et boutons
                                                  secondaires

  Fond général            `#FAF7F3`               Fond de l'application

  Surface                 `#FFFFFF`               Cartes, panneaux,
                                                  champs

  Surface secondaire      `#F6F0EB`               Fonds secondaires

  Texte principal         `#252525`               Titres et contenu

  Texte secondaire        `#6B6670`               Métadonnées,
                                                  descriptions

  Bordure                 `#E9E1DC`               Séparateurs et contours

  Succès                  `#23834D`               Résumé terminé,
                                                  connexion active

  Avertissement           `#C77A24`               Éléments en attente

  Erreur                  `#C94B43`               Erreurs et actions
                                                  destructives
  -----------------------------------------------------------------------

Les couleurs des catégories peuvent être distinctes et pastel : -
Développement : pêche/orange pâle. - IA & Data : lavande pâle. -
Cybersécurité : jaune doré pâle.

Ne pas utiliser ces couleurs de catégorie pour les CTA globaux.

### 3.3 Typographie et échelle

  Élément              Taille indicative Graisse
  ------------------ ------------------- ----------
  Titre de page                30--36 px 700
  Titre de section             22--26 px 650--700
  Titre de carte               16--18 px 600
  Texte courant                14--16 px 400
  Métadonnées                  12--13 px 400
  Boutons                      14--15 px 600

Utiliser une hauteur de ligne confortable. Les titres d'articles peuvent
être tronqués sur une ligne avec accès au titre complet au survol ou
dans la page de détail.

### 3.4 Formes et profondeur

-   Rayon des cartes : 18--24 px.
-   Rayon des champs et boutons : 12--16 px.
-   Boutons principaux en pilule ou rectangle très arrondi.
-   Bordures fines plutôt que séparations épaisses.
-   Ombres diffuses et peu contrastées.
-   Espacement construit sur une échelle cohérente de 4 ou 8 px.

------------------------------------------------------------------------

## 4. Structure globale de l'application

### 4.1 Navigation latérale

La sidebar est persistante sur desktop.

Ordre des éléments :

1.  Logo MindBoard.
2.  Accueil.
3.  Bibliothèque.
4.  Révisions.
5.  Intégration Notion avec état de connexion.
6.  Paramètres.
7.  Séparateur.
8.  Profil utilisateur en bas.
9.  Bouton Déconnexion sous le profil.

Le profil utilisateur affiche : - avatar ; - prénom et nom ; - adresse
e-mail ; - chevron ouvrant les actions de compte.

Le bouton **Déconnexion** est visible en bas de la sidebar. Il doit être
distinct du profil et demander une confirmation si la session contient
des changements non enregistrés.

État actif de navigation : - fond pêche pâle ; - icône et texte orange
foncé ; - aucun effet animé excessif.

### 4.2 Barre supérieure

Sur les pages principales : - champ de recherche ; - bouton orange
**Ajouter un article** ; - cloche de notifications avec indicateur
discret lorsqu'il existe une nouveauté.

La recherche couvre au minimum les titres d'articles, les sources, les
résumés et les catégories. Elle peut proposer des résultats instantanés,
avec un état vide clair.

### 4.3 Grille et responsive

-   Desktop large : contenu principal avec largeur confortable.
-   Tablette : réduire les colonnes et conserver les actions
    principales.
-   Mobile : sidebar remplacée par une navigation compacte ou un menu ;
    les listes passent en une colonne.
-   La grille de catégories passe de 3 colonnes à 2 puis 1 selon la
    largeur disponible.
-   Aucun élément ne doit nécessiter un survol pour devenir utilisable
    sur tactile.

------------------------------------------------------------------------

## 5. Composant ArticleRow

Composant commun à la bibliothèque et aux catégories.

### 5.1 Structure

De gauche à droite : 1. miniature de l'article ; 2. titre et métadonnées
; 3. tags de catégorie/technologie ; 4. statut de traitement ; 5. nombre
de flashcards ; 6. menu contextuel.

### 5.2 Style

-   Miniature carrée ou légèrement paysage, coins arrondis.
-   Titre en semi-gras, une ligne si la largeur le permet.
-   Domaine et date en texte secondaire.
-   Tags discrets avec fonds pastel.
-   Badge **Résumé** vert doux.
-   Badge **Court** orange pâle.
-   Icône de cartes avec compteur.
-   Menu `⋮` pour les actions secondaires.

### 5.3 Menu contextuel

Actions possibles : - Ouvrir l'article original. - Consulter le
résumé. - Voir les flashcards. - Changer de catégorie. - Modifier les
tags. - Supprimer l'article.

La suppression doit être confirmée. Ne pas placer une action destructive
comme action principale.

------------------------------------------------------------------------

## 6. États et micro-interactions

Chaque action doit fournir un retour clair :

-   **En cours :** spinner ou libellé de progression.
-   **Succès :** confirmation discrète, sans bloquer le parcours.
-   **Erreur :** message actionnable et possibilité de réessayer.
-   **Désactivé :** expliquer pourquoi l'action n'est pas disponible si
    ce n'est pas évident.
-   **Vide :** expliquer la prochaine action utile.

Éviter les animations décoratives. Utiliser des transitions courtes pour
les changements d'état, les menus et les modales.

### Accessibilité

-   Contraste suffisant entre texte et fond.
-   Navigation clavier pour les menus, boutons, filtres et modales.
-   Focus visible.
-   Libellés accessibles pour les icônes seules.
-   Ne pas utiliser uniquement la couleur pour indiquer un statut.
-   Respecter `prefers-reduced-motion`.

------------------------------------------------------------------------

## 7. Responsive et comportement

  -----------------------------------------------------------------------
  Zone              Desktop           Tablette          Mobile
  ----------------- ----------------- ----------------- -----------------
  Sidebar           Fixe, largeur     Réduite ou        Menu compact
                    stable            repliable         

  Fil d'attente     Lignes            Lignes adaptées   Cartes empilées
                    horizontales                        

  Catégories        3 colonnes        2 colonnes        1 colonne

  Bibliothèque      Liste complète    Liste compacte    Cartes verticales

  Filtres           Barre visible     Barre compacte    Panneau dédié

  Profil            Carte en deux     Empilé            Empilé
                    colonnes                            
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 8. Composants à construire

-   `AppSidebar`
-   `SidebarNavItem`
-   `NotionConnectionItem`
-   `UserAccountMenu`
-   `TopBar`
-   `GlobalSearch`
-   `AddArticleButton`
-   `NotificationButton`
-   `PageHeader`
-   `ReadingQueue`
-   `PendingArticleRow`
-   `CategoryGrid`
-   `CategoryCard`
-   `ArticleRow`
-   `ArticleStatusBadge`
-   `FlashcardCount`
-   `FilterBar`
-   `EmptyState`
-   `SettingsSection`
-   `ProfileForm`
-   `ConfirmDialog`
-   `Toast`

Les composants doivent être réutilisables, typés et indépendants des
données de démonstration.

------------------------------------------------------------------------

## 9. Règles de contenu et données

-   Un article sauvegardé possède une URL canonique, un titre, une
    source et une date de sauvegarde.
-   Un article non traité apparaît dans le Fil d'attente.
-   Un article traité possède un type de traitement (`court` ou
    `résumé`) et un contenu généré.
-   Un article peut appartenir à une catégorie et posséder plusieurs
    tags.
-   Un article peut être associé à plusieurs flashcards.
-   Les catégories favorites sont une préférence utilisateur ordonnée,
    limitée à trois éléments sur l'accueil.
-   L'état Notion est propre à l'utilisateur et ne doit pas être simulé
    dans l'interface.

Les libellés d'état doivent être cohérents partout : **En attente**,
**Traitement en cours**, **Court**, **Résumé**, **Échec**.

------------------------------------------------------------------------

## 10. Critères d'acceptation UX

Les critères propres à une page sont dans le fichier de cette page.

### Navigation

-   [ ] La sidebar garde le même ordre sur toutes les pages.
-   [ ] Paramètres se trouve au-dessus du bloc utilisateur.
-   [ ] Profil et Déconnexion restent ancrés en bas de la sidebar.

------------------------------------------------------------------------

## 11. Hors périmètre du design initial

À ne pas ajouter sans validation produit : - tableaux de bord
analytiques complexes ; - fil social ou partage public ; - gamification
lourde ; - génération automatique sans action de l'utilisateur ; -
synchronisation bidirectionnelle Notion non spécifiée ; -
personnalisation visuelle avancée de l'interface.

**Règle directrice :** chaque élément visible doit aider à sauvegarder,
retrouver, comprendre ou mémoriser une connaissance.
