# Spec · Mes Favoris (abonnements)

> Tâche : [A-10](../tasks/A-10-favoris.md). Routes : [api.md](../api.md#mes-favoris--spec). Tables : [schema.md](../schema.md#subscriptions). Specs liées : [popup](popup.md), [recommandations](recommandations.md), [interface](interface.md).

## Comportement

L'utilisateur **s'abonne** à un site ou à une chaîne YouTube. La page **Mes Favoris** rassemble les derniers articles et vidéos de tous ses abonnements, du plus récent au plus ancien. Il peut en garder un dans son fil d'attente, ou en tirer un résumé ou un cours, comme pour les recommandations de l'accueil.

Sources prises en charge :

- **flux RSS et Atom** (blogs, sites d'actualité, Medium, DEV, GitHub…) ;
- **chaînes YouTube**, par leur flux Atom public (`https://www.youtube.com/feeds/videos.xml?channel_id=UC…`).

X, Instagram et LinkedIn n'ont plus de flux public : ils ne sont pas pris en charge.

Deux façons de s'abonner :

1. **Popup** : sur la page ouverte, l'extension cherche le flux que la page annonce (balise `link rel="alternate"` de type RSS ou Atom) ou, sur YouTube, l'identifiant de la chaîne. Un bouton « S'abonner » apparaît, grisé si la page n'annonce aucun flux.
2. **Page Mes Favoris** : l'utilisateur colle l'adresse d'un flux ou d'un site. Si c'est une page web, l'API y cherche le flux annoncé.

**L'API lit les flux**, jamais l'extension : elle seule applique la liste des domaines interdits, et l'extension n'a pas à demander l'accès à chaque site. Rien ne tourne en tâche de fond : la page Mes Favoris demande un rafraîchissement à son ouverture, pour les seuls abonnements lus il y a plus de 30 minutes. Le bouton « Actualiser » les relit tous.

Un article ne devient une carte que si l'utilisateur le demande : sinon le whiteboard se remplirait tout seul.

## Critères d'acceptation

### Abonnements

- **CA-1** `POST /subscriptions` avec `url` (adresse `http` ou `https`, 2 048 caractères au plus) → 201 avec l'abonnement, dont le titre est celui du flux. L'adresse peut être celle du flux, ou d'une page qui annonce un flux (le premier annoncé est suivi). Si la page n'en annonce pas, l'API essaie les adresses habituelles (`/feed`, `/rss`, `/rss.xml`, `/feed.xml`, `/atom.xml`, `/index.xml`), sous la page puis à la racine du site. Les éléments du flux sont enregistrés dans la même transaction que l'abonnement. Champ absent, inconnu ou adresse invalide → 400, rien n'est écrit.
- **CA-2** Adresse lisible, mais ni flux ni page qui en annonce un → 422 `NO_FEED`. Site injoignable, réponse en erreur, trop lente (8 s) ou flux trop gros (2 Mo) → 502 `FEED_UNAVAILABLE`. Rien n'est écrit. Une page web de plus de 2 Mo n'est lue que jusqu'à cette limite.
- **CA-3** Déjà abonné au même flux → 409 `SUBSCRIPTION_EXISTS`, garanti par PostgreSQL (`subscriptions_user_feed_key`). Un autre utilisateur peut s'abonner au même flux.
- **CA-4** 20 abonnements au plus par utilisateur : le vingt et unième → 409 `TOO_MANY_SUBSCRIPTIONS`.
- **CA-5** Domaine interdit, pour l'adresse donnée comme pour le flux trouvé → 422 `DOMAIN_BLOCKED`. Les éléments d'un flux qui pointent vers un domaine interdit sont écartés.
- **CA-6** L'API ne lit que des adresses publiques : une adresse qui désigne la machine, le réseau local ou une adresse réservée (`localhost`, `127.0.0.1`, `10.x`, `192.168.x`, `169.254.x`, `::1`…) → 422 `ADDRESS_NOT_ALLOWED`, y compris après une redirection (3 au plus) ou par un nom de domaine qui y mène. Le contrôle porte sur l'adresse réellement contactée.
- **CA-7** `DELETE /subscriptions/:id` → 204, ses éléments sont supprimés en cascade. Celui d'un autre utilisateur → 404, sans effet.

### Fil des favoris

- **CA-8** `GET /feed` ne renvoie que les éléments de l'utilisateur, les plus récents d'abord (100 au plus), avec le nom de leur source et `saved` (vrai si le lien est déjà une carte). `?subscription=<id>` limite à une source ; celle d'un autre utilisateur → 404.
- **CA-9** `POST /subscriptions/refresh` relit les abonnements lus il y a plus de 30 minutes ; avec `{ "force": true }`, tous. Les flux sont lus **avant** la transaction. Puis une seule transaction ajoute les nouveaux éléments (un lien déjà connu n'est pas répété), met à jour la date de lecture et ne garde que les 30 plus récents par source. Une erreur après la première écriture ne laisse rien en base.
- **CA-10** Un flux en panne n'empêche pas les autres : il garde ses éléments et sa date de lecture, et son identifiant est renvoyé dans `failed`.
- **CA-11** Le contenu des flux est une donnée : titre sur une ligne, sans balise, coupé à 300 caractères ; lien en `http` ou `https`, sans fragment, résolu par rapport au flux ; élément sans titre ou sans lien ignoré. Une entité externe XML fait refuser le flux, et les entités internes ne sont pas développées. Les éléments d'une chaîne YouTube, ou qui pointent vers YouTube, sont des vidéos ; les autres, des articles.
- **CA-15** `DELETE /feed/:id` supprime un élément du fil : il disparaît de `GET /feed` et un rafraîchissement ne le ramène pas, même si le flux le contient encore. Celui d'un autre utilisateur → 404, sans effet.

### Extension

- **CA-12** Popup : sur une page qui annonce un flux, ou sur une page YouTube dont la chaîne est connue, « S'abonner » abonne en un clic et affiche « Abonné » avec un lien vers Mes Favoris. Déjà abonné : le bouton l'indique dès l'ouverture. Sans flux, le bouton est grisé et le popup dit pourquoi.
- **CA-13** Page Mes Favoris, dans la navigation entre Bibliothèque et Whiteboard : en haut, le filtre par source et « Gérer mes sources », qui ouvre une fenêtre avec le tableau des abonnements (source, type, dernière lecture, « Se désabonner ») ; puis le fil des éléments avec type, titre (lien vers la page), source et date ; « Actualiser » ; formulaire pour s'abonner par adresse. Les erreurs s'affichent dans la page. Rafraîchissement à l'ouverture, avec un indicateur d'attente ; le fil déjà connu s'affiche tout de suite.
- **CA-14** Chaque élément propose « Cours », « Résumé », « Garder » et « Supprimer », comme une recommandation (lecture de la page, enregistrement en carte, génération). Chaque élément a aussi un choix de catégorie : « Cours » et « Résumé » restent désactivés tant qu'elle n'est pas choisie, et l'article est rangé dans celle-ci ; « Garder » l'utilise sans l'exiger, comme pour une [recommandation](recommandations.md) (CA-18). Un élément déjà enregistré le montre. « Supprimer » le retire du fil (CA-15).
