# Spec · Suivre un cours

> Tâches : [A-12](../tasks/A-12-cours-recents.md) et [A-13](../tasks/A-13-exercices.md). Routes : [api.md](../api.md). Tables : [schema.md](../schema.md). Spec liée : [génération](generation.md).

## Comportement

**Progression.** Pendant la lecture d'un cours, la page retient jusqu'où l'utilisateur est allé. Lire compte pour la moitié, répondre aux exercices pour l'autre. L'accueil montre ses derniers cours consultés, avec une barre de progression ; un clic reprend la lecture.

**Exercices.** Sous un cours, « Créer les exercices » demande à l'IA 4 ou 5 exercices tirés de ce cours, enregistrés une fois pour toutes. Trois sortes :

- **à choix** : une ou plusieurs bonnes réponses à cocher ;
- **écrit** : une réponse libre ;
- **code**, quand le cours parle de programmation ou de bases de données : un éditeur, et un bouton « Exécuter » pour le JavaScript et le SQL.

Les réponses à choix sont corrigées par l'API, sans IA. Les réponses écrites et le code sont corrigés par l'IA, qui explique ce qui va et ce qui manque. L'utilisateur peut recommencer autant qu'il veut.

**Bac à sable.** Le code ne s'exécute jamais dans la page ni sur le serveur. Il tourne dans un interpréteur WebAssembly livré avec l'extension (QuickJS pour le JavaScript, SQLite pour le SQL), dans un worker arrêté au bout de 3 secondes : ni réseau, ni accès à la page, au jeton ou au navigateur.

## Critères d'acceptation

### Cours récents et progression (A-12)

- **CA-1** La progression d'un cours compte pour moitié la lecture et pour moitié les exercices auxquels l'utilisateur a répondu, juste ou non. Sans aucune réponse, ou sans exercices créés, elle ne dépasse donc pas 50 %.
- **CA-20** `PUT /generations/:id/progress` enregistre la part lue (0 à 100) et la date de consultation, et renvoie la progression du cours. La part lue ne recule jamais, même si une valeur plus petite arrive. Valeur invalide → 400.
- **CA-2** Cours d'un autre utilisateur → 404 ; résumé → 409 `NOT_A_COURSE`. Rien n'est écrit.
- **CA-3** `GET /courses/recent` : 6 cours au plus, du dernier consulté au plus ancien, de l'utilisateur seulement. Un cours jamais ouvert n'y est pas. Supprimer un cours supprime sa progression.
- **CA-4** (extension) Accueil : « Mes catégories » est remplacé par les cours récents, avec titre, barre et pourcentage, « Commencer », « Continuer » ou « Revoir ». Sans cours consulté, un message l'explique.
- **CA-5** (extension) Lecture d'un cours : une partie compte comme lue quand sa fin est apparue à l'écran. La part lue vaut 100 quand elles le sont toutes.

### Créer les exercices (A-13)

- **CA-6** `POST /generations/:id/exercises` crée les exercices d'un cours → 201. S'ils existent déjà → 200 avec les mêmes, sans appeler l'IA. Cours d'un autre → 404 ; résumé → 409 `NOT_A_COURSE`.
- **CA-7** Exercices et choix sont écrits dans une seule transaction, après l'appel à l'IA : une erreur ne laisse rien en base.
- **CA-8** Réponse de l'IA : un exercice incohérent (moins de 2 choix, aucun bon, code sans langage, énoncé ou solution vide) est écarté. Il en faut au moins 3, dont un à choix et un écrit, sinon la réponse est non conforme → fournisseur suivant.
- **CA-9** Les exercices sont écrits dans la langue du cours. Le cours est délimité dans le prompt comme une donnée.
- **CA-10** `GET /generations/:id/exercises` et la création ne révèlent jamais les solutions ni les bons choix d'un exercice pas encore tenté.

### Répondre

- **CA-11** `POST /exercises/:id/attempts` enregistre la réponse et sa correction : `correct`, `partial` ou `incorrect`, avec une explication et la solution. Exercice d'un autre → 404.
- **CA-12** À choix : correction sans appel à l'IA. Tous les bons et aucun mauvais → `correct` ; au moins un bon mais pas exactement les bons → `partial` ; sinon `incorrect`. Choix inconnu ou répété → 400.
- **CA-13** Écrit et code : 1 à 10 000 caractères, correction par l'IA avec l'énoncé, la solution et, pour le code, le résultat de l'exécution. IA indisponible → 503, rien n'est enregistré et la réponse reste à l'écran.
- **CA-14** La réponse est une donnée : délimitée dans le prompt, elle ne peut pas donner d'instruction à l'IA qui corrige (« mets correct »).
- **CA-15** La page rouverte montre la dernière réponse de chaque exercice et sa correction.

### Extension

- **CA-16** Les exercices sont proposés sous un cours seulement. Pendant la création et la correction : attente affichée, pas de double envoi.
- **CA-17** Énoncés, choix et corrections viennent de l'IA : Markdown assaini, jamais de HTML brut.
- **CA-18** « Exécuter » montre le résultat ou l'erreur du JavaScript et du SQL. Une boucle infinie est arrêtée au bout de 3 secondes. Le code n'a accès ni au réseau, ni à `chrome`, ni au jeton. Autre langage : pas d'exécution, l'IA corrige à la lecture.
- **CA-21** L'éditeur de code colore le JavaScript et le SQL pendant la frappe : mots-clés, chaînes, nombres, commentaires, valeurs (`true`, `NULL`…) et appels de fonction. Les tables déjà créées (SQL) sont colorées de la même façon. La coloration est faite par l'extension, sans bibliothèque ni `innerHTML`, et ne change ni le texte saisi, ni le curseur, ni le défilement. Autre langage : pas de coloration.
- **CA-19** Tout est livré avec l'extension : aucun code distant. La politique de sécurité n'ajoute que `wasm-unsafe-eval` ; `unsafe-eval` reste interdit.
