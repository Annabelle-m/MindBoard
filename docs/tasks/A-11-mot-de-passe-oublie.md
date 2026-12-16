---
statut: en cours        # à faire | en cours | terminée
backlog: A-11
responsable: Tom (avec Claude)
branche: claude/project-thread-4odgsl
---

# A-11 - Mot de passe oublié (code de récupération)

## Objectif

Permettre à un utilisateur qui a oublié son mot de passe d'en choisir un nouveau depuis l'écran de connexion, sans service d'e-mail. Demandé par Tom le 16 décembre. Tâche à ajouter au backlog par le binôme.

## Dépendances

A-02 (authentification), B-02 (connexion dans l'extension), B-13 (profil) : terminées.

## Spécification liée

[docs/specs/auth.md, section Mot de passe oublié](../specs/auth.md#mot-de-passe-oublié) : CA-25 à CA-35. CA-1 est complété (le code est renvoyé à l'inscription).
Routes ([docs/api.md](../api.md)) : `POST /auth/register` (renvoie `recovery_code`), `POST /auth/reset-password`, `POST /me/recovery-code`. `User.has_recovery_code`.
Schéma : colonne `users.recovery_code_hash` ([docs/schema.md](../schema.md)), script [db/maj/A-11-mot-de-passe-oublie.sql](../../db/maj/A-11-mot-de-passe-oublie.sql).

## Tests à écrire avant le développement

| Critère | Test (fichier et nom) | État |
| --- | --- | --- |
| CA-1, CA-25 | `api/test/auth.test.ts` CA-1 ; `api/test/recovery.test.ts` « code de récupération à l'inscription » | au vert |
| CA-26 à CA-29 | `api/test/recovery.test.ts` « POST /auth/reset-password » (dont deux réinitialisations simultanées) | au vert |
| CA-30 | `api/test/recovery.test.ts` « POST /me/recovery-code » | au vert |
| CA-31 | `api/test/recovery.test.ts` « le hash du code n'est jamais renvoyé » | au vert |
| CA-32, CA-33, CA-35 | `extension/tests/auth-forms.test.ts` (balisage de login.html) ; `extension/tests/auth.test.ts` | au vert |
| CA-34 | `extension/tests/auth.test.ts` « nouveau code depuis le profil » | au vert |
| CA-32, CA-33, CA-35 | `npm run check:chrome` (popup, Chromium réel) : lignes `A-11` | au vert |

## Notes et décisions

- **Code de récupération plutôt qu'e-mail** (choix de Tom, 16 décembre) : aucun service externe à configurer la veille de l'oral. Comme les codes de secours d'un compte à double authentification.
- Code de 16 caractères, alphabet de Crockford (sans `I`, `L`, `O`, `U`) : 80 bits d'aléa, `crypto.randomInt`. Haché en argon2id, comme le mot de passe ; casse, espaces et tirets ignorés à la saisie.
- **Usage unique** : la réinitialisation remplace mot de passe et code dans un seul `UPDATE ... WHERE recovery_code_hash = <ancien hash>`. Deux essais simultanés avec le même code : le second ne trouve plus la ligne et reçoit 401.
- Réponse identique (401 `INVALID_RECOVERY_CODE`, même durée grâce à un hash factice) pour un email inconnu, un compte sans code et un mauvais code : on ne peut pas tester l'existence d'un compte.
- Extension : après l'inscription ou la réinitialisation, le jeton n'est enregistré qu'une fois le code noté (« J'ai noté mon code, continuer »). Sinon login.html partirait aussitôt vers l'accueil et le code ne serait jamais vu.
- Les comptes créés avant A-11 n'ont pas de code (`NULL`) : le profil l'indique et propose « Nouveau code » (mot de passe demandé).
- Modules API : `recovery-code.ts` (génération et hachage, importé par `auth.ts`) et `recovery.ts` (routes), séparés pour éviter un import circulaire avec `auth.ts` et `profile.ts`.
- Amélioration possible (backlog) : limiter le nombre d'essais par email ou par IP ; permettre à un admin de générer un code pour un compte qui a perdu le sien.

## Reste à faire / validations à reprendre

- [ ] Sur Supabase : exécuter `db/maj/A-11-mot-de-passe-oublie.sql` dans le SQL Editor (ajoute une colonne, ne vide rien). À faire **avant** de lancer l'API de cette branche : sans la colonne, inscription et connexion échouent.
- [ ] Relecture par le binôme, ajout de A-11 au backlog, puis mise à jour de `docs/CURRENTS.md` avant la fusion.
- [ ] `npm run check:chrome` signale toujours l'erreur CSP de la page de génération (gestionnaire inline de la section piégée du faux LLM) : déjà présente sur `main`, sans lien avec A-11.

## Preuves de recette

16 décembre 2026, PostgreSQL 16 local (base de test recréée depuis `db/init/`) :

- `api` : `npm test` → 412 tests au vert sur 413. Le seul échec (`categories` CA-4, tri de « école ») vient du classement `C` du PostgreSQL local, sans lien avec A-11. `extension` : `npm test` → 298 au vert ; `npm run typecheck` des deux côtés OK.
- Script `db/maj` appliqué sur une base créée avec le schéma de `main` et contenant un compte : le compte est conservé (sans code), colonnes et droits de `veille_api` identiques à une base créée depuis `db/init/`. `UPDATE users SET recovery_code_hash = ''` refusé par `users_recovery_code_hash_nonempty` ; `veille_api` peut écrire `recovery_code_hash` mais toujours pas `is_admin` (permission denied).
- Vraie API : mauvais code → 401 `INVALID_RECOVERY_CODE` ; bon code saisi en minuscules avec espaces → 200 et nouveau code.
- Captures (projet, dossier `a11-mot-de-passe-oublie/`) : connexion avec le lien, popup « Mot de passe oublié » avec un mauvais code, code affiché après l'inscription, nouveau code depuis le profil.
