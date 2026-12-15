---
statut: en cours
backlog: B-14 (demandée par Tom le 15 décembre, à ajouter au backlog par le binôme)
responsable: Tom (avec Claude)
branche: claude/project-thread-dfz2of
---

# B-14 - Espace admin

## Objectif

Donner aux comptes administrateurs une page réservée : statistiques globales, liste des utilisateurs, suppression d'un compte non admin, gestion des domaines interdits (jusque-là modifiables seulement en SQL). Les utilisateurs ordinaires ne voient ni le lien ni les données.

## Dépendances

A-02 (authentification), A-08 (suppression de compte), B-12 (navigation), B-13 (profil) : terminées. **Touche aussi la piste A** (schéma, droits de `veille_api`, routes `/admin/*`) : relecture d'Annabelle nécessaire.

## Spécification liée

[docs/specs/admin.md](../specs/admin.md), CA-1 à CA-15. Routes : section « Administration » de [docs/api.md](../api.md). Schéma : colonne `users.is_admin` dans [docs/schema.md](../schema.md).

## Tests à écrire avant le développement

| Critère | Test (fichier et nom) | État |
| --- | --- | --- |
| CA-1 | `api/test/admin.test.ts` « CA-1 », `api/test/auth.test.ts` (`is_admin: false` à l'inscription) | vert |
| CA-2 à CA-12 | `api/test/admin.test.ts` | vert |
| CA-13 | `api/test/admin.test.ts` « création des comptes admin » | vert |
| CA-14 | `extension/tests/shell.test.ts` « admin CA-14 », `extension/tests/admin.test.ts` | vert |
| CA-15 | `extension/tests/admin.test.ts` | vert |

## Notes et décisions

- **Comment devient-on admin** : colonne `is_admin boolean NOT NULL DEFAULT false`. `veille_api` n'a plus qu'un `INSERT` par colonnes sur `users` (sans `is_admin`) et aucun `UPDATE` sur `is_admin` : même une faille dans l'API ne permettrait pas de se promouvoir. Les deux comptes demandés par Tom sont créés par `npm run create-admins` avec le rôle propriétaire, à partir de `.env` : aucun mot de passe dans le dépôt.
- **Statut relu à chaque requête** : `is_admin` n'est pas dans le JWT ; `requireUser` relit déjà l'utilisateur en base, donc un admin rétrogradé perd l'accès tout de suite (CA-3).
- **403 et non 404** pour un non-admin : l'existence des routes admin n'est pas un secret (elles sont dans `docs/api.md`).
- **Un admin ne peut pas en supprimer un autre** (ni lui-même) depuis la page : évite de se retrouver sans admin. Pour son propre compte, `DELETE /me` reste possible.
- **Exception à la règle de propriété** : les routes admin voient tous les comptes, mais seulement des compteurs, jamais le contenu des cartes, générations ou clés.
- **Domaines** : `www.` initial retiré, minuscules. Retirer un domaine ne restaure rien ; en ajouter un ne supprime pas les cartes existantes.

## Reste à faire / validations à reprendre

- [ ] Recréer le volume (`docker compose down -v`, puis `up -d`), car le schéma change. Les comptes de test sont à recréer.
- [ ] Remplir `ADMIN_*` dans `.env`, lancer `cd api && npm run create-admins`, se connecter avec un admin : le lien « Administration » apparaît ; avec un compte ordinaire, il n'apparaît pas et `admin.html` affiche « Accès réservé aux administrateurs ».
- [ ] Ajouter B-14 au backlog et mettre à jour `docs/CURRENTS.md` (réservé au binôme).
- [ ] Relecture de la partie API par Annabelle.

## Preuves de recette

- 15 décembre, PostgreSQL 16 local : 313 tests API, dont les nouveaux pour l'admin, au vert sauf `categories.test.ts` CA-4 (tri par nom qui dépend de la collation de la base locale, échoue aussi sur `main` dans cet environnement) ; 242 tests de l'extension au vert ; `tsc --noEmit` propre des deux côtés.
- Chromium avec l'extension chargée : un admin voit la page complète, un compte ordinaire voit « Accès réservé aux administrateurs » et pas de lien.
