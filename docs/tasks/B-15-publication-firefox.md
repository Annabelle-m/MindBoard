---
statut: en cours
backlog: B-15 (à ajouter au backlog, avec l'accord de la propriétaire)
responsable: Annabelle
branche: B-15-publication-firefox, puis B-15-demande-envoyee
---

# B-15 - Publier l'extension pour Firefox et Android

## Objectif

Installer MindBoard gratuitement depuis addons.mozilla.org, sur ordinateur et sur un téléphone Android.

## Notes et décisions

- Firefox 140 au minimum (142 sur Android) : versions qui affichent elles-mêmes le consentement aux données transmises. En dessous, il faudrait écrire un écran de consentement.
- Données déclarées : authentification, identité, adresses et contenu des pages enregistrées.
- Textes de la fiche et marche à suivre : [firefox.md](../publication/firefox.md).

## Reste à faire / validations à reprendre

- [x] Manifest, test du manifest, `npm run package` et instructions de construction.
- [x] Limites dans l'API : 50 comptes, 10 résumés et cours par compte et par jour (auth CA-39, génération CA-40 et CA-41).
- [x] `db/maj/B-15-limites.sql` passé sur Neon le 23 décembre 2026.
- [ ] Toujours sans limite : essais de connexion, corrections d'exercices et recommandations.
- [ ] Whiteboard sur téléphone : la sélection de plusieurs cartes demande la touche Maj.
- [ ] Essai sur un vrai téléphone Android.
- [x] Version 0.1.0 envoyée sur addons.mozilla.org par la propriétaire le 23 décembre 2026.
- [ ] Réponse de Mozilla, puis installation depuis la fiche en ligne.

## Preuves de recette

- 23 décembre 2026 : 357 tests de l'extension passent ; `web-ext lint` : 0 erreur, 5 avertissements ; reconstruction depuis le paquet source identique au paquet envoyé.
- Même date : 7 pages affichées à 390 px de large dans Chromium, sans débordement horizontal. Pas encore essayé dans Firefox pour Android.
- Même date : limites de l'API en production, 523 tests de l'API et 357 de l'extension. Les limites n'ont pas été déclenchées en ligne.
