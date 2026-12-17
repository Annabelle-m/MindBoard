# Spec · Recommandations

> Tâche : [A-09](../tasks/A-09-recommandations.md). Routes : [api.md](../api.md). Tables : [schema.md](../schema.md). Specs liées : [génération](generation.md), [interface](interface.md).

## Comportement

Dans les **paramètres**, l'utilisateur renseigne ses centres d'intérêt : un **nom** (« PostgreSQL », « cuisine japonaise ») et une **fréquence** (chaque jour, chaque semaine, chaque mois). Sur l'**accueil**, un encart propose des liens sur ces sujets : vidéo, article, documentation ou post. Pour chacun, l'utilisateur lance un cours ou un résumé, le garde dans son fil d'attente, ou le supprime.

Rien ne tourne en tâche de fond : l'accueil demande de nouvelles propositions à son ouverture. Pour limiter les appels à l'IA, il y a **au plus un renouvellement par jour**, sur **un seul sujet tiré au hasard**, et **3 propositions** en tout. En supprimer une n'en fait pas venir d'autre.

Étapes d'un renouvellement (`POST /recommendations/refresh`) :

1. L'API tire au hasard un sujet parmi ceux dont le délai est écoulé, et lit les titres des dernières cartes et des pages déjà proposées sur ce sujet.
2. L'IA se place en **expert du sujet**, quel que soit le mot renseigné. Elle nomme 5 **incontournables** (idées, œuvres, personnes, moments qu'une personne cultivée doit connaître) et 12 **sources reconnues** : grandes entreprises et institutions du domaine, médias et revues spécialisés, musées, universités, créateurs et conférences. Elle ne donne que des noms, jamais d'adresse. Au moins 5 publient dans la langue choisie dans les paramètres (CA-26). Les résumés et les cours sont, eux, toujours écrits dans cette langue ([génération](generation.md), CA-34).
3. L'API vérifie ces noms : une source est **reconnue** si elle a un article sur Wikipédia en anglais, qui exige une notoriété établie. Son site officiel et sa chaîne YouTube officielle viennent alors de **Wikidata** (CA-21).
4. L'API rassemble de vrais liens, sans clé :
   - les vidéos les plus vues des chaînes reconnues (YouTube) ;
   - les articles les plus votés des sites reconnus (Hacker News) ;
   - les articles de presse et de référence que Wikipédia cite sur chaque incontournable, dans la langue de l'utilisateur et en anglais (CA-22) ;
   - PeerTube, Hacker News et, pour un utilisateur en français, Journal du hacker et HAL.

   Une page de Wikipédia n'est jamais proposée : elle sert seulement à trouver les sources officielles qu'elle cite.

   Elle ne garde que les liens en `https` vers un **site vérifié** (table `trusted_domains`) ou une **source reconnue**.
5. Toujours en expert, l'IA classe les **10 meilleurs résultats** à consulter, **par leur numéro**, et dit en une phrase ce qu'il faut en savoir. Elle voit les votes, les vues, la page Wikipédia qui cite le lien, et si le site est celui d'une source reconnue. Elle ne peut pas proposer un lien absent de la liste. L'API en garde 3, en respectant CA-7, CA-23, CA-24, CA-26 et CA-27.
6. Une seule transaction enregistre les propositions et la date de renouvellement du sujet.

## Critères d'acceptation

### Centres d'intérêt

- **CA-1** `POST /preferences` avec un nom (1 à 80 caractères) et une fréquence (`daily`, `weekly`, `monthly`) → 201. Autre valeur, champ absent ou inconnu → 400, rien n'est écrit.
- **CA-2** Un nom déjà utilisé par l'utilisateur, sans tenir compte des majuscules → 409. Un autre utilisateur peut l'utiliser. L'unicité est garantie par PostgreSQL.
- **CA-3** 10 centres d'intérêt au plus par utilisateur : le onzième → 409.
- **CA-4** Modifier ou supprimer celui d'un autre utilisateur → 404, sans effet. Supprimer un centre d'intérêt supprime ses recommandations.
- **CA-5** Changer le nom rend le sujet à renouveler tout de suite ; changer la fréquence, non.


### Recommandations

- **CA-6** Un sujet est à renouveler s'il ne l'a jamais été, ou depuis au moins 1, 7 ou 30 jours de calendrier selon sa fréquence. Un renouvellement en prend **un seul, au hasard** (pas le dernier ajouté). Si l'un des sujets de l'utilisateur a déjà été renouvelé aujourd'hui, ou si aucun n'est à renouveler : aucun appel à l'IA ni aux recherches.
- **CA-7** 3 propositions au plus par renouvellement, dont **au moins une vidéo et un article ou post** dès que le classement de l'IA en contient : s'il manque un des deux parmi les 3 premiers, l'API prend le mieux classé des 10. Un lien que l'IA n'a pas classé n'est jamais proposé, même pour compléter : mieux vaut 2 liens pertinents que 3. Seule exception : la vidéo obligatoire (CA-28). Seuls des liens trouvés par les recherches sont enregistrés, avec leur titre et leur type. Un numéro inconnu ou répété dans la réponse de l'IA est ignoré.
- **CA-8** Sont écartés : les liens déjà enregistrés en carte ou déjà proposés à l'utilisateur, les domaines interdits et leurs sous-domaines, les adresses qui ne sont pas en `http` ou `https`.
- **CA-17** Un lien n'est proposé que s'il est en `https` et vient d'un site de `trusted_domains`, d'un site ou d'une chaîne YouTube reconnus (CA-21), sous-domaines compris. `trusted_domains` contient des institutions, des universités, des documentations officielles et des titres de presse. Un domaine à la fois vérifié et interdit est refusé, comme les pages que n'importe qui publie sur un site vérifié (Docker Hub, Wikipédia) et les projets présentés par leur auteur (« Show HN »). Une proposition en attente dont le site a été interdit ou écarté depuis (Wikipédia) n'est plus affichée.
- **CA-9** Les propositions et la date de renouvellement du sujet sont écrites dans une seule transaction, après les appels à l'IA. Une erreur après la première écriture ne laisse rien en base. Si de nouvelles propositions arrivent, toutes celles encore en attente passent à `expired` : jamais plus de 3 à l'écran. Deux onglets ouverts en même temps ne donnent qu'un renouvellement.
- **CA-10** IA indisponible, ou toutes les recherches en panne → 503 : rien n'est écrit et le sujet reste à renouveler. Une seule recherche en panne : les autres suffisent.
- **CA-11** `GET /recommendations` ne renvoie que les propositions en attente de l'utilisateur. `PATCH /recommendations/:id` les passe à `accepted` ou `dismissed` ; celle d'un autre utilisateur → 404.
- **CA-12** Les titres trouvés sont des données : délimités dans le prompt, ils ne peuvent ni fermer leur balise ni donner d'instruction.

- **CA-19** Expertise : l'IA nomme d'abord les incontournables du sujet, et chacun est cherché séparément, en plus du sujet. Les pages déjà proposées sur ce sujet lui sont rappelées, pour qu'elle passe à d'autres incontournables. Un incontournable illisible ou en trop est ignoré.
- **CA-20** Classement : seuls comptent les 10 premiers liens du classement. Sont écartés du classement, par consigne à l'IA : le hors sujet, les homonymes, l'actualité sans intérêt durable, la publicité et les titres racoleurs.
- **CA-21** Source reconnue, pour n'importe quel sujet : article sur Wikipédia en anglais (ni absent, ni homonymie), puis site officiel (`P856`) et chaîne YouTube (`P2397`) lus sur Wikidata. N'en est pas un : une plateforme où n'importe qui publie (YouTube, Medium, Reddit, X…), une page sur le site d'un autre, une adresse IP ou locale. Wikipédia ou Wikidata en panne : les sites vérifiés suffisent. Un lien vers un PDF est écarté : l'extension ne sait pas le lire.
- **CA-22** Les articles cités par Wikipédia sont proposés avec leur titre, sauf ceux qu'elle signale morts ou payants. Avant l'enregistrement, l'API vérifie que les liens classés existent encore : une page disparue (404, 410, site introuvable) est remplacée par la suivante du classement. Cette vérification n'appelle jamais une adresse privée.
- **CA-23** Pertinence : l'IA note chaque lien classé sur 10 ; sous 7, il n'est pas proposé, sauf la vidéo obligatoire (CA-28). Les études HAL ne sont soumises à l'IA que si les sources reconnues donnent moins de 5 articles. Les vidéos PeerTube le sont toujours, car les vidéos les plus vues d'une grande chaîne parlent souvent d'autre chose que du sujet.
- **CA-25** Articles et posts : le site officiel d'une source reconnue est signalé à l'IA, qui le classe devant une autre page de même intérêt. Les vidéos ne sont pas concernées.
- **CA-26** Langue : l'IA indique la langue de chaque lien classé. Passent d'abord ceux dans la langue choisie dans les paramètres, puis ceux en anglais, puis les autres ; le tirage de CA-24 se fait à l'intérieur de chaque groupe. La vidéo ou l'article garantis par CA-7 peuvent venir du groupe suivant.
- **CA-27** Sources différentes : jamais deux articles ou posts du même site (sous-domaines compris), ni deux vidéos de la même chaîne YouTube. Le suivant du classement prend la place ; s'il n'y en a pas, il y a moins de 3 propositions.
- **CA-28** Vidéo obligatoire (demande d'Annabelle, 17 décembre) : chaque renouvellement contient une vidéo, affichée en premier. Si aucune n'est notée 7 ou plus, l'API prend la première que l'IA a classée, sinon celle dont le titre parle du sujet, sinon la première trouvée. Elle vient toujours d'une source vérifiée (CA-17). Il n'y en a pas seulement si aucune recherche n'a trouvé de vidéo.
- **CA-24** Variété : parmi les 10 liens classés, ceux notés 8 ou plus sont tirés au hasard, devant les autres. Un mot supprimé puis rajouté ne donne donc pas toujours les mêmes liens. Les autres gardent l'ordre du classement.

### Extension

- **CA-13** Paramètres, « Mes centres d'intérêt » : ajouter (nom et fréquence), changer la fréquence, supprimer ; les erreurs s'affichent dans l'encart.
- **CA-19** L'accueil montre les propositions en carrousel, vidéos en premier : une à la fois, avec un point par proposition pour passer de l'une à l'autre. Elles défilent seules toutes les 6 secondes ; le défilement s'arrête quand la souris ou le clavier est sur l'encart, quand une liste y est ouverte, et il n'a pas lieu si le système demande moins d'animations.
- **CA-14** Accueil : les propositions (3 au plus), avec type, titre (lien vers la page), site, sujet et raison du choix. Sans centre d'intérêt, l'encart mène aux paramètres. Pendant la recherche, un indicateur d'attente ; le reste de l'accueil est déjà utilisable.
- **CA-15** « Cours » et « Résumé » demandent le niveau, lisent la page, l'enregistrent et génèrent. « Garder » l'ajoute au fil d'attente. La proposition disparaît alors. Page illisible ou accès refusé : message, la proposition reste.
- Une vidéo PeerTube est lue avec sa description et ses sous-titres ([extraction](extraction.md), CA-11).
- **CA-18** Chaque proposition a un choix de catégorie, comme dans le fil d'attente : « Cours » et « Résumé » restent désactivés tant qu'elle n'est pas choisie. Rien n'est enregistré avant le clic ; l'article est alors rangé dans cette catégorie. « Garder » l'utilise si elle est choisie, sans l'exiger.
- **CA-16** « Supprimer » retire la proposition, qui ne reviendra pas. Rien ne la remplace et l'IA n'est pas appelée, même en rechargeant la page.
