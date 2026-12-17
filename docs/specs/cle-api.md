# Spec · Clé LLM de l'utilisateur

> Pilote : piste A. Tâches : A-07 (API), B-11 (extension). Priorité S. Routes : [api.md](../api.md). Schéma : table `user_llm_keys`.

## Comportement

Un utilisateur peut enregistrer jusqu'à 5 clés, chacune chez un fournisseur compatible avec l'API d'OpenAI (URL, modèle, clé). Dans les paramètres, il choisit d'un clic **le service gratuit ou l'une de ses clés**, sans rien supprimer (demande d'Annabelle, 16 décembre). Avec une clé active, ses générations passent d'abord par elle, puis par le relais gratuit si elle échoue. Chaque clé est chiffrée en AES-256-GCM avec la clé maître `LLM_KEY_ENCRYPTION_KEY` du `.env` et un IV aléatoire de 12 octets à chaque écriture. Seuls ses 4 derniers caractères sont conservés en clair.

## Critères d'acceptation

- **CA-1** `POST` valide → 201 avec `base_url`, `model`, `key_last4` ; en base, `key_ciphertext` ne contient pas la clé en clair.
- **CA-2** La même clé enregistrée deux fois produit deux IV différents.
- **CA-3** `base_url` en `http://` ou clé trop courte → 400, rien n'est écrit.
- **CA-4** Aucune route ne renvoie la clé ; aucun journal ne la contient (vérifié en capturant les journaux pendant les tests).
- **CA-5** Sans clé, la liste est vide ; `DELETE` → 204, puis 404.
- **CA-6** Avec une clé active, la génération appelle d'abord ce fournisseur (`provider = 'user'`) ; s'il échoue, le relais gratuit prend le relais.
- **CA-7** (extension) Les paramètres affichent chaque clé (`••••1234`) et permettent d'en ajouter et d'en supprimer ; le champ est vidé après l'envoi et la clé n'est jamais conservée dans l'extension.

Critères ajoutés le 16 décembre :

- **CA-14** Activer une clé désactive celle qui l'était, dans une seule transaction. PostgreSQL refuse deux clés actives pour un même utilisateur. Ajouter une clé l'active.
- **CA-15** Désactiver la clé active, ou la supprimer, revient au service gratuit. Une clé inactive est conservée et n'est jamais appelée, ni pour une génération, ni pour les recommandations ou les exercices.
- **CA-16** (extension) Le service gratuit et les clés forment un seul choix : un clic suffit pour basculer, l'effet est immédiat, et le choix utilisé est indiqué. En cas d'erreur, l'ancien choix reste affiché.
- **CA-17** 5 clés au plus : la sixième → 409, rien ne change.

Critères ajoutés le 17 décembre (crédits épuisés) :

- **CA-18** Si la clé active répond 429 ou 402 (crédits ou jetons épuisés) et qu'un fournisseur gratuit prend le relais, la réponse réussie porte l'en-tête `X-LLM-Warning: user-key-quota`. L'extension affiche alors un avertissement « Votre clé API n'a plus de crédits » dans la page visible, ou dans la prochaine page ouverte si la génération a été lancée depuis le popup. Une clé refusée pour une autre raison (401…) ne déclenche pas cet avertissement.
- **CA-19** Si aucun fournisseur ne répond et que tous les fournisseurs gratuits ont répondu 429 ou 402 : 503 `LLM_QUOTA_EXCEEDED`, avec un message qui dit que le service gratuit est épuisé (et la clé de l'utilisateur, si elle l'est aussi). Si seule la clé de l'utilisateur est à sec : 503 `LLM_UNAVAILABLE`, dont le message le dit. L'extension affiche ce message tel quel.

Critères ajoutés en A-07 :

- **CA-8** Chaque route exige un jeton et ne touche que les clés de l'utilisateur authentifié : celle d'un autre n'est ni visible, ni modifiée, ni supprimée, ni utilisée pour une génération.
- **CA-9** Un ajout refusé laisse les clés précédentes et le choix actif intacts.
- **CA-10** `base_url` contenant un identifiant (`https://moi:secret@…`), une requête (`?key=…`) ou un fragment → 400 : cette adresse est renvoyée par `GET`, elle ne doit pas porter de secret. Les `/` finaux sont retirés.
- **CA-11** Une clé devenue indéchiffrable (clé maître changée, ligne altérée) n'empêche pas de générer : l'incident est journalisé et le relais gratuit est utilisé.
- **CA-12** L'API refuse de démarrer si `LLM_KEY_ENCRYPTION_KEY` est absente ou ne fait pas 32 octets en base64.
- **CA-13** Une redirection demandée par un fournisseur n'est pas suivie : elle pourrait envoyer le contenu des cartes vers une adresse en `http://`. Elle compte comme un échec et le fournisseur suivant est essayé.
