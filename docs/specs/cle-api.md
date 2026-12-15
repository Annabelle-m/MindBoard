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
