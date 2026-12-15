# Spec · Cartes

> Pilote : piste A. Tâches : A-03 (API), B-04, B-05, B-06 (extension). Routes : [api.md](../api.md). Schéma : table `cards`.

## Comportement

Une carte est un lien enregistré, avec son titre, son type, le contenu extrait de la page et sa position sur le whiteboard. Chaque utilisateur a un seul whiteboard. L'URL est normalisée par l'API (fragment `#…` retiré, domaine en minuscules) avant le contrôle des doublons. Les domaines de `blocked_domains` et leurs sous-domaines sont refusés.

## Critères d'acceptation

- **CA-1** Création valide → 201 ; la carte renvoyée a l'URL sans fragment, le `domain` calculé et les valeurs envoyées (titre, type, contenu, catégorie, position).
- **CA-2** Domaine bloqué (`linkedin.com`) ou sous-domaine (`fr.linkedin.com`) → 422 `DOMAIN_BLOCKED` ; `notlinkedin.com` est accepté.
- **CA-3** Même URL deux fois pour le même utilisateur, y compris avec un fragment différent → 409 `CARD_EXISTS` avec `details.card_id` de la carte existante. Deux utilisateurs différents peuvent enregistrer la même URL.
- **CA-4** `content` de plus de 100 000 caractères → 413.
- **CA-5** Donnée invalide (URL `ftp://`, type `podcast`, titre vide, position négative, champ inconnu) → 400.
- **CA-6** Ranger une carte dans la catégorie d'un autre utilisateur → 404.
- **CA-7** Lire, modifier ou supprimer la carte d'un autre utilisateur → 404, et sa carte est inchangée.
- **CA-8** Après chaque refus (CA-2 à CA-7), le nombre de cartes en base est identique.
- **CA-9** `GET /cards` ne renvoie que les cartes de l'utilisateur, sans `content` ; le filtre `category_id` (y compris `none`) fonctionne.
- **CA-10** `PATCH` d'une position → `GET` renvoie la nouvelle position. `category_id: null` déclasse la carte.
- **CA-16** Une carte créée sans position ne recouvre aucune autre carte de l'utilisateur : elle prend la première place libre, y compris celle d'une carte supprimée ou déplacée. Les cartes des autres utilisateurs ne comptent pas. Une position envoyée est respectée.
- **CA-15** `PUT /cards/:id/content` remplace le contenu d'une carte de l'utilisateur : 204. Contenu vide → 400, trop long → 413, carte absente ou d'un autre → 404 ; dans ces cas, rien n'est modifié.
- **CA-11** Suppression → 204 ; la carte n'apparaît plus ; les générations qui la citaient existent toujours, sans cette source.
- **CA-12** (extension, popup) États affichés : enregistré, déjà enregistré (lien pour ouvrir la carte), domaine bloqué, page non prise en charge (`chrome://`, `about:`, PDF), erreur réseau.
- **CA-13** (extension, whiteboard) Chaque carte s'affiche à sa position avec titre, domaine, type et couleur de catégorie ; textes insérés avec `textContent`. État vide si aucune carte.
- **CA-14** (extension, whiteboard) Glisser-déposer : la position est enregistrée au relâchement et retrouvée après rechargement.

## Décisions

- 15 décembre : supprimer une carte garde les résumés et cours qui la citent (choix du binôme). Une génération peut donc perdre une partie de ses sources, voire toutes.
