# Spec · Extraction du contenu

> Pilote : piste B. Tâche : B-03. Décisions : [D-04, D-05](../tasks/lot-0-cadrage.md).

## Comportement

Quand l'utilisateur enregistre la page courante, l'extension injecte à la demande (`scripting.executeScript`, permission `activeTab`) une fonction d'extraction. Aucun script n'est chargé en permanence sur les pages. La logique est une fonction pure, `extract(document, url)`, testée sur des pages HTML enregistrées dans les tests.

Résultat : `{ url, title, kind, content }`. `content` est du texte brut (pas de HTML), espaces normalisés, tronqué à 100 000 caractères.

## Sites et types pris en charge

| Page | `kind` | Titre | Contenu |
| --- | --- | --- | --- |
| Vidéo YouTube (`youtube.com/watch`, `youtu.be`) | `video` | titre de la vidéo | titre, description et **transcription**, quand YouTube en propose une |
| Chaîne ou liste de lecture YouTube (`/@…`, `/channel/`, `/c/`, `/user/`, `/playlist`) | `video` | titre de la chaîne ou de la liste | titre et description |
| Vidéo PeerTube (`/videos/watch/…`, `/w/…`, sur tout site PeerTube) | `video` | titre de la vidéo | titre, description et sous-titres, par l'API publique du site |
| Post X (`x.com`, `twitter.com`, `/status/`) | `post` | « Post de @compte » | texte du post |
| Post Instagram (`instagram.com/p/`, `/reel/`) | `post` | « Post de @compte » | légende du post |
| Documentation (domaine ou chemin contenant `docs`, `developer`, `reference`, `api`, `man`) | `documentation` | titre de la page | texte principal (Readability) |
| Toute autre page web | `article` | `og:title` ou `<title>` | texte principal (Readability), sinon texte de `<body>` |

Le type détecté est proposé dans le popup ; l'utilisateur peut le corriger avant d'enregistrer.

Non pris en charge (message « Page non prise en charge ») : `chrome://`, `about:`, `moz-extension://`, `chrome-extension://`, `file://`, pages du Chrome Web Store et d'addons.mozilla.org (injection interdite), PDF, page sans texte.

## Domaines bloqués

La liste fait foi côté API (`blocked_domains`, 422). Liste initiale : `linkedin.com`, `facebook.com` (conditions d'utilisation qui interdisent la réutilisation du contenu). L'extension ne fait que relayer l'erreur.

## Critères d'acceptation

- **CA-1** Article enregistré dans les tests → `kind = article`, titre attendu, `content` qui contient le premier paragraphe de l'article et pas le menu de navigation.
- **CA-2** Page de documentation → `kind = documentation`.
- **CA-3** Vidéo YouTube → `kind = video`, titre et description de la vidéo. Une chaîne ou une liste de lecture YouTube est aussi une vidéo.
- **CA-8** Transcription YouTube : lue dans le panneau que YouTube affiche, au moment d'enregistrer ou de générer, jamais à l'ouverture du popup. Le panneau est refermé s'il ne l'était pas. Elle est ajoutée après la description, sans les minutages.
- **CA-9** Vidéo sans transcription, ou panneau qui ne répond pas en 8 secondes → titre et description, et un message le dit.
- **CA-10** Vidéo déjà enregistrée sans transcription : « Enregistrer le lien », « Résumer » ou « Cours » depuis le popup complète la carte existante.
- **CA-11** Vidéo PeerTube (`/videos/watch/…` ou `/w/…`, quel que soit le site) : le contenu est le titre, la description et les sous-titres, en français si possible, lus par l'API publique du même site. Type « vidéo ». Sans sous-titres : titre et description. Si le site n'est pas PeerTube, la page est lue normalement.
- **CA-4** Post X → `kind = post`, texte du post.
- **CA-5** Contenu de plus de 100 000 caractères → tronqué à exactement 100 000.
- **CA-6** `content` ne contient aucune balise HTML ni texte de `<script>` ou `<style>`.
- **CA-7** URL `chrome://`, `about:` ou PDF → erreur « page non prise en charge », sans appel à l'API.
