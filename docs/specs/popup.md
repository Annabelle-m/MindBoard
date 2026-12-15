# Spec · Popup

> Pilote : piste B. Tâches : B-02, B-04, B-08. Specs liées : [auth](auth.md), [cartes](cartes.md), [extraction](extraction.md), [génération](generation.md).

## Comportement

Le popup agit sur la page courante.

- **Non connecté** : formulaires de connexion et d'inscription.
- **Connecté** : titre et type détectés (type modifiable), choix facultatif d'une catégorie, boutons « Enregistrer », « Résumer », « Cours », lien « Ouvrir le whiteboard », bouton « Déconnexion ».
- « Résumer » et « Cours » enregistrent d'abord la page si elle ne l'est pas (ou réutilisent la carte existante en cas de 409), puis lancent la génération et l'ouvrent à la fin.

## Critères d'acceptation

- **CA-1** Sans jeton, seuls les formulaires sont affichés.
- **CA-2** « Enregistrer » sur une page nouvelle → message « Enregistré » et lien vers la carte.
- **CA-3** Page déjà enregistrée (409) → « Déjà enregistrée » avec lien vers la carte existante.
- **CA-4** Domaine bloqué (422) → message dédié ; page non prise en charge → message dédié ; API injoignable → « Serveur injoignable, vérifiez l'URL de l'API dans les options ».
- **CA-5** « Résumer » sur une page non enregistrée → la carte est créée, puis la génération ; « Résumer » sur une page déjà enregistrée → aucune nouvelle carte.
- **CA-6** Pendant la génération, boutons désactivés et indicateur d'attente ; un deuxième clic n'envoie rien.
- **CA-7** 503 → « Les services d'IA sont indisponibles, réessayez plus tard ».
- **CA-8** Tous les textes venant de la page ou de l'API sont insérés avec `textContent`.
