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
ROLLBACK;

-- Interdit : supprimer ou modifier une table (« must be owner »)
DROP TABLE cards;
ALTER TABLE cards ADD COLUMN pirate text;
-- Interdit : créer une table (« permission denied for schema public »)
CREATE TABLE pirate (id int);
-- Interdit : modifier la liste des domaines bloqués
INSERT INTO blocked_domains VALUES ('exemple.fr', 'essai');
-- Interdit : modifier ou supprimer un utilisateur, effacer des sections directement
UPDATE users SET email = 'x@exemple.fr';
DELETE FROM sections;
