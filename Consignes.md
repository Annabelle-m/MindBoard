# Extension Chrome/Firefox et BDD - v2

> **Auteur : Geoffroy Ladrat**
>
> - **Travail individuel ou en binôme** - **3 jours et demi** de développement
> - La dernière demi-journée sera consacrée aux finitions et aux oraux.
> - **Oral** le jeudi 17 décembre 2026 de **15 h à 17 h**.
> - Des **événements aléatoires** peuvent survenir en cours de projet et vous amener à revoir vos priorités.

## Le sujet

**Développez une extension Chrome ou Firefox que vous auriez envie d'utiliser au quotidien !**

Le sujet est libre. Votre projet doit justifier l'utilisation d'une **base de données relationnelle**. Dès le départ, identifiez les données à modéliser et une fonctionnalité qui nécessitera plusieurs écritures dans une même **transaction**.

Votre extension passera par une **API** pour lire et écrire ses données dans **PostgreSQL**. Vous êtes libres de choisir le langage et les outils pour développer l'API.

## Déployer et sécuriser le projet

| À mettre en place | Comment le vérifier ? |
| --- | --- |
| Déployez **PostgreSQL avec Docker Compose**. Un autre groupe doit pouvoir lancer le projet sur sa machine en suivant votre README. | Enregistrez des données depuis l'extension. Supprimez puis recréez le conteneur PostgreSQL. Retrouvez-vous vos données dans l'extension ? |
| Créez un **compte PostgreSQL dédié à l'API** et limitez ses droits au strict nécessaire. Gardez les secrets côté serveur, hors du dépôt et de l'extension. | Avec ce compte, testez une opération autorisée et une opération interdite, par exemple la suppression d'une table. |
| **Sécurisez l'API**. Validez les données côté serveur, contrôlez les droits de l'utilisateur sur les données concernées et utilisez des requêtes paramétrées pour éviter les injections SQL (un ORM vous simplifiera la vie). | Appelez l'API sans passer par l'extension. Envoyez une donnée invalide ou tentez une action interdite. Vérifiez que l'API refuse la demande et que la base reste inchangée. |

## Garantir l'intégrité des données

### 1. Les contraintes et les clés étrangères

Définissez les **contraintes et les clés étrangères** adaptées à votre projet. Essayez d'enfreindre l'une de vos règles directement en SQL, sans passer par l'API. Vérifiez que PostgreSQL refuse l'écriture et identifiez la contrainte en cause.

<details>
<summary>Exemple : Sauvegarder les onglets d'une session de navigation (y compris les formulaires en cours de saisie, la position du scroll, etc.)</summary>

| Ce que PostgreSQL doit refuser | Contrainte SQL |
| --- | --- |
| Enregistrer un onglet dont l'URL vaut `NULL` | `NOT NULL` sur `url` |
| Attribuer une position négative à un onglet | `CHECK (position >= 0)` |
| Rattacher un onglet à une session inexistante | `FOREIGN KEY (session_id) REFERENCES sessions(id)` |
| Donner la même position à deux onglets d'une même session | `UNIQUE (session_id, position)` |

</details>

### 2. Les transactions

Développez la fonctionnalité qui nécessite plusieurs écritures. Regroupez-les dans une **transaction** et expliquez pourquoi elles doivent toutes réussir ensemble. Provoquez une erreur après la première écriture et vérifiez qu'aucune des modifications n'a été conservée.

<details>
<summary>Exemple : Et si l'enregistrement du 12ᵉ onglet échoue ?</summary>

Vous sauvegardez vos 25 onglets pour les rouvrir plus tard, dans le bon ordre et avec les formulaires en cours de saisie. Si l'enregistrement s'arrête au 12ᵉ, que reste-t-il en base de cette nouvelle session ?

</details>

## Utilisation de l'IA et tests

**L'IA est autorisée (et encouragée).** Chacun doit maîtriser le périmètre fonctionnel et l'architecture du projet, y compris les parties réalisées par son binôme ou par l'IA.

Vous devez néanmoins mettre en place une véritable méthodologie de travail avec vos agents (SDD, par exemple). Consignez dans le dépôt les spécifications et les tâches à réaliser. Votre binôme ou un nouvel agent doit pouvoir reprendre le travail sans relire vos conversations.

Préparez vos **tests automatisés** à partir des spécifications avant de déléguer le développement. Vérifiez que le code proposé répond aux spécifications et relancez les tests après chaque modification. Si un test échoue, ne laissez pas l'agent modifier le résultat attendu pour faire passer son code.

<details>
<summary>Exemple : Les 25 onglets s'ouvrent… dans le désordre !</summary>

Si votre test vérifie uniquement le nombre d'onglets, il passe. Comment vérifieriez-vous que chacun a retrouvé sa place ?

</details>

## Livrables attendus

Regroupez dans un **dépôt Git** les éléments suivants.

- [ ] Le **code source** de l'extension et de l'API, les tests automatisés, le fichier Docker Compose et les scripts d'initialisation de la BDD.
- [ ] Le **schéma relationnel** de votre base.
- [ ] Un **README** pour configurer et lancer le projet, installer l'extension et reproduire les tests, avec un exemple de configuration sans secrets.
- [ ] Vos documents de travail avec les agents IA, si vous en utilisez (spécifications, instructions, tâches…).

## Présentation orale

Préparez une démonstration complète de votre extension. À partir d'une action de l'utilisateur, présentez l'architecture du projet et votre modèle relationnel.

Montrez comment vous garantissez la **persistance, la sécurité et l'intégrité des données**. Présentez brièvement vos tests, votre méthode de travail avec l'IA si vous l'avez utilisée et vos réponses aux éventuels imprévus.

**Chacun doit pouvoir expliquer et justifier l'ensemble des choix du groupe.**

---

## Application au projet MindBoard

> Section ajoutée par le binôme. Le texte ci-dessus est la consigne d'origine, non modifiée. Les identifiants renvoient au [backlog](docs/BACKLOG.md).

**MindBoard** est une extension de veille technologique. Depuis une page (article, documentation, vidéo YouTube, post X ou Instagram…), l'utilisateur enregistre le lien sous forme de carte, demande un résumé ou un cours, puis organise ses cartes par catégories sur un whiteboard.

| Exigence de la consigne | Réponse de MindBoard | Vérification |
| --- | --- | --- |
| Justifier une base relationnelle | Données liées et propres à chaque utilisateur : cartes, catégories, générations et leurs sources, domaines interdits ([schéma](docs/schema.md)) | E-05 |
| Fonctionnalité à plusieurs écritures en transaction | Créer un résumé ou un cours écrit `generations`, puis `generation_sources` et `sections`, dans une seule transaction ouverte après l'appel au LLM | A-06 |
| API entre l'extension et PostgreSQL | API Node/TypeScript, seule à parler à la base et au LLM | A-01 |
| PostgreSQL avec Docker Compose, persistance | Volume nommé ; données retrouvées après suppression du conteneur | R-05 |
| Compte dédié aux droits limités | Rôle `veille_api`, propriétaire d'aucune table, droits accordés table par table | R-01 |
| Secrets hors du dépôt et de l'extension | `.env` ignoré par Git ; clé LLM de l'utilisateur chiffrée en base et jamais renvoyée | A-07 |
| Sécuriser l'API | Validation de chaque corps, filtrage par utilisateur (404 sinon), requêtes paramétrées | R-02 |
| Contraintes et clés étrangères | CHECK, UNIQUE, FK composites `(id, user_id)` qui empêchent de mélanger les données de deux utilisateurs | R-01 |
| Erreur provoquée après la première écriture | Échec forcé pendant la création d'une génération : aucune ligne conservée | A-06 |
| Méthodologie avec l'IA (SDD) | Règles dans [AGENTS.md](AGENTS.md), catalogue dans le backlog, un fichier par tâche dans `docs/tasks/`, specs dans `docs/specs/`, vue d'ensemble dans [CURRENTS.md](docs/CURRENTS.md) | E-01 |
| Tests écrits avant le développement | Tests tirés des critères d'acceptation ; l'ordre des sources et des sections est vérifié, pas seulement leur nombre | A-06, B-03 |
| README utilisable par un autre groupe | Testé depuis un clone propre | E-04 |
| Oral et imprévus | Scénario de démonstration, données de secours, imprévus consignés | E-06, E-07 |

**Notre équivalent du « 12ᵉ onglet »** : un cours tiré de trois cartes produit six sections. Si l'écriture de la quatrième section échoue, la transaction est annulée : il ne reste ni génération vide, ni génération sans ses sources ou avec un cours incomplet.
