# Publier MindBoard sur addons.mozilla.org

Les deux fichiers à envoyer se créent avec `cd extension && npm run package`, dans `extension/paquets/` :

- `mindboard-<version>.zip` : l'extension ;
- `mindboard-<version>-sources.zip` : le code source, demandé parce que l'extension est construite avec esbuild.

À chaque nouvel envoi, augmenter `version` dans `extension/static/manifest.json`. L'identifiant `mindboard@mindboard.local` ne doit plus changer après le premier envoi.

## Reprendre un envoi

- Un envoi interrompu après le zip reste en brouillon : le reprendre depuis [Mes modules](https://addons.mozilla.org/developers/addons). Le recommencer donne l'erreur « Un identifiant identique a été trouvé ».
- Une nouvelle version s'envoie depuis la fiche existante, jamais avec « Proposer un nouveau module ».

## Textes de la fiche

**Nom** : MindBoard

**Résumé** : Enregistrez vos articles et vidéos de veille, organisez-les sur un tableau et obtenez des résumés et des cours écrits par une IA.

**Description** :

MindBoard garde vos liens de veille au même endroit et vous aide à en retenir l'essentiel.

- Enregistrez la page ouverte en un clic : article, documentation ou vidéo.
- Rangez vos liens par catégorie, dans une bibliothèque ou sur un tableau.
- Générez un résumé ou un cours avec exercices, à partir d'un ou plusieurs liens.
- Suivez vos sites et chaînes préférés, et recevez des propositions sur vos centres d'intérêt.

Un compte gratuit est nécessaire ; il se crée depuis l'extension. Le nombre de comptes et de résumés par jour est limité. Les résumés et les cours sont écrits par une IA et peuvent contenir des erreurs.

**Site d'assistance** : https://github.com/Annabelle-m/MindBoard/issues

**Licence** : Tous droits réservés

## Règles de confidentialité

**Données envoyées.** MindBoard envoie à son serveur ce qui est nécessaire à son fonctionnement :

- votre prénom, votre nom, votre adresse e-mail et votre mot de passe, pour votre compte ;
- l'adresse, le titre et le texte des pages que vous choisissez d'enregistrer ;
- vos catégories, centres d'intérêt, abonnements, résumés, cours et réponses aux exercices ;
- votre clé d'IA personnelle, si vous en ajoutez une.

L'extension ne lit une page que lorsque vous l'utilisez sur cette page. Elle ne suit pas votre navigation, n'affiche pas de publicité et ne vend aucune donnée.

**Conservation.** Les données sont hébergées à Francfort (Allemagne), chez Vercel pour le serveur et Neon pour la base. Le mot de passe est haché et la clé d'IA est chiffrée : aucun des deux n'est réaffiché.

**Services tiers.** Pour écrire un résumé, un cours ou une correction, le texte concerné est transmis à un fournisseur d'IA : Google Gemini, OpenRouter, Groq, ou celui de votre clé personnelle. Chacun applique ses propres conditions, qui peuvent permettre la réutilisation des textes reçus : n'enregistrez pas de page confidentielle. Vos centres d'intérêt servent à interroger des moteurs de recherche publics, comme Wikipédia ou Hacker News, sans votre identité. Les miniatures et les lecteurs vidéo sont chargés depuis YouTube ou le site de la vidéo.

**Suppression.** Vous pouvez supprimer une carte à tout moment, ou votre compte et toutes ses données depuis « Mon profil ».

**Contact.** Le site d'assistance indiqué sur la fiche de l'extension.

## Note pour les relecteurs (en anglais)

An account is required and can be created for free from the popup (no email confirmation). To test: open any article, click the MindBoard button, save the page, then generate a summary. Each account is limited to 10 summaries or courses per day. Build instructions are in README.md, in the source package.
