---
statut: en cours       # à faire | en cours | terminée
backlog: A-07
responsable: Annabelle (piste A)
branche: A-07-cle-llm
---

# A-07 - Clé LLM de l'utilisateur

## Objectif

Un utilisateur peut rattacher son propre fournisseur d'IA. Ses résumés et ses cours passent d'abord par lui, et sa clé reste secrète. Débloque B-11.

## Dépendances

- A-05 : fusionnée. A-06 : fusionnée (la génération utilise la clé).

## Spécification liée

[cle-api.md](../specs/cle-api.md), CA-1 à CA-6 et CA-8 à CA-13 (CA-7 relève de B-11). Routes `/me/llm-key` de [api.md](../api.md).

## Tests à écrire avant le développement

| Critère | Test | État |
| --- | --- | --- |
| CA-1 à CA-6, CA-8 à CA-11 | `api/test/llm-keys.test.ts` | passe |
| CA-12 | `api/test/config.test.ts` | passe |
| CA-13 | `api/test/llm.test.ts` | passe |

## Notes et décisions

- **Chiffrer plutôt que hacher** : un mot de passe se vérifie, un hash suffit. Ici l'API doit retrouver la clé pour l'envoyer au fournisseur, donc elle la chiffre. La clé maître est dans le `.env`, pas en base : une copie de la base seule ne révèle aucune clé.
- **AES-256-GCM** : en plus de chiffrer, il produit un tag. Au déchiffrement, une donnée modifiée ou une mauvaise clé maître est détectée au lieu de donner un texte faux.
- **Un IV neuf à chaque écriture** : deux enregistrements de la même clé donnent deux chiffrés différents. Réutiliser un IV avec la même clé maître casserait la protection de GCM.
- **Une seule requête pour créer ou remplacer** : `INSERT … ON CONFLICT (user_id) DO UPDATE`. La clé primaire `user_id` garantit une seule clé par utilisateur.
- **Critères CA-8 à CA-13 ajoutés à la spec** pendant la tâche, à relire par Tom. Les plus importants : une adresse ne peut pas contenir de secret (CA-10), une clé indéchiffrable n'empêche pas de générer (CA-11), une redirection n'est pas suivie (CA-13).
- **`LLM_KEY_ENCRYPTION_KEY` devient obligatoire** : l'API ne démarre plus sans elle.
- **Tests existants** : seule la préparation a changé (`buildApp` reçoit la clé maître). Le test de la configuration complète attend un champ de plus.
- **Attente maximale** : 30 s par fournisseur, donc environ 120 s avec la clé de l'utilisateur et les trois gratuits.

Limite connue : l'API appelle l'adresse `https://` choisie par l'utilisateur, y compris une adresse du réseau local. C'est sans conséquence tant que chacun lance l'API sur sa machine. À restreindre si l'API est un jour hébergée pour plusieurs personnes (à ajouter au backlog si le binôme le souhaite).

## Reste à faire / validations à reprendre

- [ ] Fusionner `E-03-openrouter` d'abord : cette branche la contient.
- [ ] Relecture par l'autre membre, critères CA-8 à CA-13 compris.
- [ ] Tom vérifie que son `.env` contient une vraie `LLM_KEY_ENCRYPTION_KEY` (`openssl rand -base64 32`), sinon l'API refuse de démarrer.
- [ ] À la fusion, avec l'accord du binôme : mettre à jour `docs/CURRENTS.md` (A-07 et la validation « Clé API d'un utilisateur »).

## Preuves de recette

Contrôle du 15 décembre 2026, macOS, Node 26, PostgreSQL 17 :

- `npm test` : 237 tests passent ; `npm run typecheck` sans erreur.
- Après récupération de `E-03-openrouter` : 242 tests passent, sous Node 26 et Node 22. Deux conflits réglés (`llm.ts`, `test/helpers/db.ts`) en gardant les deux apports ; le test CA-13 utilise `openrouter` à la place de `mistral`, sans changer la règle vérifiée.
- Tests éprouvés : avec un IV fixe, sans vérification du tag, en suivant les redirections, en essayant le relais avant l'utilisateur ou en journalisant la clé, au moins un test échoue à chaque fois.
- Vrai serveur (base de test) et vrai fournisseur : une clé Groq enregistrée comme clé personnelle produit un résumé avec `provider = "user"`. La clé est absente des journaux et du chiffré en base (IV de 12 octets, tag de 16).
- En SQL direct, PostgreSQL refuse une adresse en `http://`, un IV ou un tag de mauvaise taille, un `key_last4` de 2 caractères et un modèle vide.
