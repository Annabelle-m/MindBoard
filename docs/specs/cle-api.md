# Spec · Clé LLM de l'utilisateur

> Pilote : piste A. Tâches : A-07 (API), B-11 (extension). Priorité S. Routes : [api.md](../api.md). Schéma : table `user_llm_keys`.

## Comportement

Un utilisateur peut rattacher son propre fournisseur compatible avec l'API d'OpenAI (URL, modèle, clé). Ses générations passent alors d'abord par lui, puis par le relais gratuit. La clé est chiffrée en AES-256-GCM avec la clé maître `LLM_KEY_ENCRYPTION_KEY` du `.env` et un IV aléatoire de 12 octets à chaque écriture. Seuls ses 4 derniers caractères sont conservés en clair.

## Critères d'acceptation

- **CA-1** `PUT` valide → 200 avec `base_url`, `model`, `key_last4` ; en base, `key_ciphertext` ne contient pas la clé en clair.
- **CA-2** Deux `PUT` successifs de la même clé produisent deux IV différents.
- **CA-3** `base_url` en `http://` ou clé trop courte → 400, rien n'est écrit.
- **CA-4** Aucune route ne renvoie la clé ; aucun journal ne la contient (vérifié en capturant les journaux pendant les tests).
- **CA-5** `GET` sans clé → 404 ; `DELETE` → 204 puis `GET` → 404.
- **CA-6** Avec une clé enregistrée, la génération appelle d'abord ce fournisseur (`provider = 'user'`) ; s'il échoue, le relais gratuit prend le relais.
- **CA-7** (extension) La page d'options affiche `••••1234`, permet de remplacer et de supprimer ; le champ est vidé après l'envoi et la clé n'est jamais conservée dans l'extension.

Critères ajoutés en A-07 :

- **CA-8** Chaque route exige un jeton et ne touche que la clé de l'utilisateur authentifié : celle d'un autre n'est ni visible, ni modifiée, ni supprimée, ni utilisée pour une génération.
- **CA-9** Un second `PUT` remplace l'URL, le modèle et la clé ; il n'y a jamais plus d'une ligne par utilisateur. Un `PUT` refusé laisse la clé précédente intacte.
- **CA-10** `base_url` contenant un identifiant (`https://moi:secret@…`), une requête (`?key=…`) ou un fragment → 400 : cette adresse est renvoyée par `GET`, elle ne doit pas porter de secret. Les `/` finaux sont retirés.
- **CA-11** Une clé devenue indéchiffrable (clé maître changée, ligne altérée) n'empêche pas de générer : l'incident est journalisé et le relais gratuit est utilisé.
- **CA-12** L'API refuse de démarrer si `LLM_KEY_ENCRYPTION_KEY` est absente ou ne fait pas 32 octets en base64.
- **CA-13** Une redirection demandée par un fournisseur n'est pas suivie : elle pourrait envoyer le contenu des cartes vers une adresse en `http://`. Elle compte comme un échec et le fournisseur suivant est essayé.
