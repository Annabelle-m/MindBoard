-- R-01 · Droits du compte de l'API. Exécuté avec le rôle veille_api.
-- Une opération autorisée réussit ; les opérations interdites sont refusées.
-- Tout se passe dans une transaction annulée : la base reste inchangée.
\set ON_ERROR_STOP off
SELECT current_user AS connecte_en_tant_que;

BEGIN;
-- Autorisé : lire et écrire ses données
INSERT INTO users (first_name, last_name, email, password_hash)
  VALUES ('Recette', 'Droits', 'recette.droits@exemple.fr', 'hash') RETURNING id;
SELECT count(*) AS domaines_bloques_lisibles FROM blocked_domains;
-- Autorisé : modifier ses informations et son mot de passe, supprimer son compte (A-08)
UPDATE users SET first_name = 'Modifié', last_name = 'Modifié', email = 'recette.droits2@exemple.fr', password_hash = 'autre'
  WHERE email = 'recette.droits@exemple.fr' RETURNING first_name;
DELETE FROM users WHERE email = 'recette.droits2@exemple.fr' RETURNING id;
ROLLBACK;

-- Interdit : supprimer ou modifier une table (« must be owner »)
DROP TABLE cards;
ALTER TABLE cards ADD COLUMN pirate text;
-- Interdit : créer une table (« permission denied for schema public »)
CREATE TABLE pirate (id int);
-- Interdit : modifier la liste des domaines bloqués
INSERT INTO blocked_domains VALUES ('exemple.fr', 'essai');
-- Interdit : changer l'identifiant ou la date de création d'un compte (seules 4 colonnes sont modifiables)
UPDATE users SET id = DEFAULT;
UPDATE users SET created_at = now();
-- Interdit : effacer des sections directement
DELETE FROM sections;
