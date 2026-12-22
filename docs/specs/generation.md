# Spec · Résumés et cours

> Pilote : piste A. Tâches : A-05, A-06 (API), B-08, B-09, B-10 (extension). Routes : [api.md](../api.md). Décision : [D-06](../tasks/lot-0-cadrage.md). Configuration : [config/llm.md](../config/llm.md).

## Comportement

À partir d'une liste ordonnée de 1 à 10 cartes, l'utilisateur demande un **résumé** (`summary`) ou un **cours** (`course`). L'API :

1. vérifie le corps et que toutes les cartes lui appartiennent (sinon 404, sans appeler le LLM) ;
2. construit le prompt : instructions, puis le contenu de chaque carte délimité et présenté comme une donnée. Budget de 40 000 caractères au total, ou 20 000 pour Groq (limite de son offre gratuite), partagé à parts égales entre les cartes (chaque contenu est tronqué à sa part) ;
3. appelle les fournisseurs dans l'ordre : clé de l'utilisateur si elle existe, puis Gemini, OpenRouter, Groq. On passe au suivant sur toute erreur HTTP (quota 429, panne 5xx, clé refusée 401 ou 403, compte sans offre 402…), erreur réseau, délai dépassé (30 s pour un résumé, 60 s pour un cours) ou réponse non conforme à D-06 ;
4. **après** la réponse, ouvre **une seule transaction** : `generations` (avec le fournisseur et le modèle réellement utilisés), `generation_sources` (position = ordre de `card_ids`), `sections` (position = ordre du LLM). La moindre erreur annule tout.

Si aucun fournisseur ne répond correctement : 503 `LLM_UNAVAILABLE`, rien n'est écrit.

### Format attendu du LLM (D-06)

```json
{ "title": "…", "sections": [ { "title": "…", "content": "…" } ] }
```

Titre de 1 à 300 caractères ; 1 à 12 sections ; titre de section de 1 à 200 caractères ; contenu Markdown de 1 à 20 000 caractères. Résumé : 2 à 5 sections, adaptées au niveau choisi (voir ci-dessous).

### Contenu d'un cours

Un cours fait passer de la compréhension à la pratique, en 8 à 10 sections :

1. **Explication** : « Objectifs », puis 3 à 5 sections, une par notion, avec un exemple concret pour chacune ;
2. **Mise en situation** : un cas réaliste, résolu pas à pas ;
3. **Exercices** : 4 exercices de difficulté croissante, puis « Corrigés », une section à part, avec le raisonnement ;
4. « Points à retenir ».

L'utilisateur choisit le **niveau** : débutant (`beginner`), expérimenté (`experienced`) ou expert (`expert`). Il change le vocabulaire, la profondeur et la difficulté. Les faits viennent d'abord des sources ; quand elles sont trop courtes, l'IA complète avec des connaissances bien établies, annoncées par « Complément : ». Le niveau est ajouté au titre enregistré, pour distinguer deux cours sur les mêmes cartes.

### Suppression d'une carte source

La génération est conservée ; la carte disparaît de ses sources (choix du binôme, 15 décembre).

## Critères d'acceptation

- **CA-1** Génération réussie → 201 ; chaque source est à sa position (ordre de `card_ids`) et chaque section à sa position (ordre du LLM) : les tests comparent les valeurs dans l'ordre, pas seulement le nombre.
- **CA-2** `provider` et `model` indiquent le fournisseur réellement utilisé.
- **CA-3** Relais : le faux LLM 1 répond 429, le faux LLM 2 répond correctement → 201 avec `provider` du LLM 2.
- **CA-4** Réponse non conforme (JSON invalide, aucune section, titre de section vide) d'un fournisseur → passage au suivant.
- **CA-5** Tous les fournisseurs échouent → 503 et aucune ligne dans `generations`, `generation_sources`, `sections`.
- **CA-6** Une carte absente ou d'un autre utilisateur dans `card_ids` → 404, sans appel au LLM et sans écriture.
- **CA-7** `card_ids` vide, de plus de 10 éléments ou avec un doublon, `kind` inconnu → 400.
- **CA-8** Erreur provoquée après la première écriture (fonction transactionnelle appelée avec une section au titre vide, ou une carte d'un autre utilisateur) → aucune ligne conservée dans les trois tables.
- **CA-9** Le contenu des pages est délimité dans le prompt ; une page qui contient « ignore les instructions précédentes » ne change pas le format demandé (vérifié sur le prompt envoyé au faux LLM).
- **CA-25** Les options propres à un fournisseur (réflexion désactivée chez OpenRouter) ne sont envoyées qu'à lui.
- **CA-24** Réponse dont les accents sont écrits en entités HTML (au moins 3, comme `donn&eacutees`) → traitée comme non conforme, passage au suivant. Une entité isolée, dans un cours sur HTML par exemple, est acceptée.
- **CA-22** Le LLM est appelé hors transaction : pendant l'attente, aucune connexion à la base n'est occupée.
- **CA-23** Une carte source supprimée pendant l'appel au LLM → 404, et aucune ligne conservée.
- **CA-18** Panne réseau, délai dépassé, 401, 402, 403 ou 5xx d'un fournisseur → passage au suivant. Un fournisseur sans clé dans le `.env` n'est jamais appelé.
- **CA-19** Un contenu de page qui contient `</source>` ne peut pas fermer son délimiteur.
- **CA-20** Le budget de contenu du fournisseur appelé (40 000 caractères, 20 000 pour Groq) est partagé à parts égales entre les cartes. Au relais, le prompt est reconstruit avec le budget du fournisseur suivant.
- **CA-21** Chaque échec est journalisé avec le fournisseur et la raison, sans clé API ni contenu de page.
- **CA-26** `level` est facultatif et n'accepte que `beginner`, `experienced` ou `expert`, pour un cours comme pour un résumé : toute autre valeur → 400, sans appel au LLM.
- **CA-27** Chaque niveau donne des consignes différentes, pour un cours et pour un résumé ; pour un cours, le prompt demande l'explication, la mise en situation, les exercices et leurs corrigés.
- **CA-28** Cours demandé avec un niveau : une réponse sans mise en situation, sans exercices ou sans corrigés est non conforme → passage au suivant.
- **CA-29** Le titre enregistré d'un cours ou d'un résumé avec un niveau se termine par « (niveau débutant) », « (niveau expérimenté) » ou « (niveau expert) », sans dépasser 300 caractères.
- **CA-30** (extension) « Cours » et « Résumé » demandent d'abord le niveau, partout où ils sont proposés ; le dernier choix est mis en avant, et fermer la fenêtre n'envoie rien.
- **CA-31** (extension) La lecture d'un cours montre ses étapes (Comprendre, Appliquer, S'exercer) ; les corrigés sont repliés, pour chercher d'abord.
- **CA-32** (extension) La lecture permet de changer le texte : résumé ou cours, et niveau. Le type et le niveau actuels sont cochés (aucun niveau pour un ancien texte, qui n'en a pas). « Changer le texte » reste désactivé tant que le choix est celui affiché, ou sans niveau. Il génère la version demandée à partir des **mêmes cartes, dans le même ordre**, puis l'affiche ; le texte d'origine est conservé.
- **CA-33** (extension) Si cette version existe déjà (mêmes cartes dans le même ordre, même type, même niveau), la plus récente est ouverte sans appeler l'IA. Les cartes sources toutes supprimées : le changement n'est pas proposé.
- **CA-34** Le texte est écrit dans la langue choisie par l'utilisateur dans ses paramètres (français par défaut, anglais, espagnol, allemand ou italien), titres compris, même si les pages sont dans une autre langue. Elle est enregistrée avec la génération. Langue inconnue → 400, l'ancienne reste.
- **CA-35** Pour un cours, les phases ont des titres fixes dans chaque langue : le contrôle de CA-28, les étapes et les corrigés repliés (CA-31) fonctionnent dans toutes.
- **CA-36** (extension) Paramètres : une langue au choix, enregistrée aussitôt. La lecture rappelle la langue choisie ; si elle a changé depuis, « Changer le texte » permet d'obtenir le même texte dans la nouvelle langue. Une version d'une autre langue n'est jamais rouverte à la place (CA-33).
- **CA-37** `length` est facultatif : `short` (concis : seulement le principal, en 2 ou 3 sections très courtes) ou `detailed` (détaillé : toutes les idées importantes, avec exemples et chiffres). Les consignes envoyées à l'IA diffèrent. Autre valeur, ou `length` avec un cours → 400, sans appel au LLM.
- **CA-38** Le titre enregistré rappelle la longueur avant le niveau : « (concis, niveau débutant) », « (détaillé, niveau expert) ».
- **CA-39** (extension) « Résumé » demande la longueur et le niveau dans la même fenêtre ; « Cours », le niveau seulement. La dernière longueur choisie est proposée. La lecture permet aussi d'en changer : deux longueurs sont deux versions différentes (CA-32, CA-33).
- **CA-40** Un compte peut demander `MAX_DAILY_GENERATIONS` résumés et cours par jour (10 par défaut, jour de Paris). Au-delà → 429 `DAILY_LIMIT_REACHED`, sans appel au LLM. Des demandes simultanées ne dépassent pas la limite. Les comptes admin ne sont pas limités.
- **CA-41** Supprimer un résumé ne redonne pas d'essai ; un échec de l'IA n'en consomme pas. Le compteur repart à zéro le lendemain. Chaque compte a le sien.
- **CA-10** `GET /generations?card_id=` ne renvoie que les générations de l'utilisateur qui citent cette carte, les plus récentes d'abord.
- **CA-11** `GET /generations/:id` renvoie sources et sections triées ; génération d'un autre utilisateur → 404.
- **CA-12** Supprimer une génération → 204 ; ses sources et sections disparaissent ; les cartes restent.
- **CA-13** Supprimer une carte source → la génération reste lisible, sans cette source.
- **CA-14** Les tests n'appellent jamais un vrai fournisseur : un faux serveur LLM local les remplace.
- **CA-15** (extension) Pendant la génération : indicateur d'attente et bouton désactivé (pas de double envoi) ; message clair en cas de 503.
- **CA-16** (extension) La vue d'une génération affiche titre, sections dans l'ordre, sources cliquables, fournisseur et modèle ; le Markdown est assaini par DOMPurify avant affichage.
- **CA-17** (extension, B-10) Sur le whiteboard, l'ordre de sélection des cartes devient l'ordre des sources.
