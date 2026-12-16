# Spec · Recommandations

> Tâche : [A-09](../tasks/A-09-recommandations.md). Routes : [api.md](../api.md). Tables : [schema.md](../schema.md). Specs liées : [génération](generation.md), [interface](interface.md).

## Comportement

Dans **Mon profil**, l'utilisateur renseigne ses centres d'intérêt : un **nom** (« PostgreSQL », « cuisine japonaise ») et une **fréquence** (chaque jour, chaque semaine, chaque mois). Sur l'**accueil**, un encart propose des liens sur ces sujets : vidéo, article, documentation ou post. Pour chacun, l'utilisateur lance un cours ou un résumé, le garde dans son fil d'attente, ou le supprime.

Rien ne tourne en tâche de fond : l'accueil demande de nouvelles propositions à son ouverture, pour les seuls sujets dont le délai est écoulé.

Étapes d'un renouvellement (`POST /recommendations/refresh`) :

1. L'API lit les sujets à renouveler (3 au plus par appel) et les titres des dernières cartes.
2. L'IA transforme chaque sujet en mots de recherche, en français et en anglais.
3. L'API interroge des **recherches publiques**, sans clé : Wikipédia (documentation), Hacker News (articles et vidéos), DEV (posts), PeerTube (vidéos). YouTube s'ajoute si `YOUTUBE_API_KEY` est renseignée.
4. L'IA choisit jusqu'à 3 résultats par sujet **par leur numéro** et explique son choix en une phrase. Elle ne peut pas proposer un lien absent de la liste.
5. Une seule transaction enregistre les propositions et la date de renouvellement du sujet.

## Critères d'acceptation

### Centres d'intérêt

- **CA-1** `POST /preferences` avec un nom (1 à 80 caractères) et une fréquence (`daily`, `weekly`, `monthly`) → 201. Autre valeur, champ absent ou inconnu → 400, rien n'est écrit.
- **CA-2** Un nom déjà utilisé par l'utilisateur, sans tenir compte des majuscules → 409. Un autre utilisateur peut l'utiliser. L'unicité est garantie par PostgreSQL.
- **CA-3** 10 centres d'intérêt au plus par utilisateur : le onzième → 409.
- **CA-4** Modifier ou supprimer celui d'un autre utilisateur → 404, sans effet. Supprimer un centre d'intérêt supprime ses recommandations.
- **CA-5** Changer le nom rend le sujet à renouveler tout de suite ; changer la fréquence, non.

### Recommandations

- **CA-6** Un sujet est à renouveler s'il ne l'a jamais été, ou depuis au moins 1, 7 ou 30 jours de calendrier selon sa fréquence. Aucun sujet à renouveler : aucun appel à l'IA ni aux recherches.
- **CA-7** Seuls des liens trouvés par les recherches sont enregistrés, avec leur titre et leur type. Un numéro inconnu ou répété dans la réponse de l'IA est ignoré.
- **CA-8** Sont écartés : les liens déjà enregistrés en carte ou déjà proposés à l'utilisateur, les domaines interdits et leurs sous-domaines, les adresses qui ne sont pas en `http` ou `https`.
- **CA-9** Les propositions d'un sujet et sa date de renouvellement sont écrites dans une seule transaction, après les appels à l'IA. Une erreur après la première écriture ne laisse rien en base. Les propositions en attente du même sujet, si de nouvelles arrivent, passent à `expired`.
- **CA-10** IA indisponible, ou toutes les recherches en panne → 503 : rien n'est écrit et le sujet reste à renouveler. Une seule recherche en panne : les autres suffisent.
- **CA-11** `GET /recommendations` ne renvoie que les propositions en attente de l'utilisateur. `PATCH /recommendations/:id` les passe à `accepted` ou `dismissed` ; celle d'un autre utilisateur → 404.
- **CA-12** Les titres trouvés sont des données : délimités dans le prompt, ils ne peuvent ni fermer leur balise ni donner d'instruction. La clé YouTube n'est ni journalisée, ni placée dans une adresse.

### Extension

- **CA-13** Profil, « Mes centres d'intérêt » : ajouter (nom et fréquence), changer la fréquence, supprimer ; les erreurs s'affichent dans l'encart.
- **CA-14** Accueil : 3 propositions au plus à la fois, avec type, titre (lien vers la page), site, sujet et raison du choix. Sans centre d'intérêt, l'encart mène au profil. Pendant la recherche, un indicateur d'attente ; le reste de l'accueil est déjà utilisable.
- **CA-15** « Cours » et « Résumé » demandent le niveau, lisent la page, l'enregistrent et génèrent. « Garder » l'ajoute au fil d'attente. La proposition disparaît alors. Page illisible ou accès refusé : message, la proposition reste.
- Une vidéo PeerTube est lue avec sa description et ses sous-titres ([extraction](extraction.md), CA-11).
- **CA-16** « Supprimer » retire la proposition, qui ne reviendra pas, et la suivante prend sa place.
