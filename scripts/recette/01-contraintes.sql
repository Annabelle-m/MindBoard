-- R-01 · Chaque règle du schéma est enfreinte directement en SQL : PostgreSQL doit refuser
-- l'écriture, et le script affiche la contrainte en cause. Exécuté par le rôle propriétaire,
-- dans une transaction annulée à la fin : la base reste inchangée.
\set ON_ERROR_STOP on
BEGIN;

CREATE FUNCTION pg_temp.essai(regle text, requete text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  nom text;
BEGIN
  EXECUTE requete;
  RAISE EXCEPTION 'ÉCHEC DE LA RECETTE : « % » a été accepté', regle;
EXCEPTION
  WHEN integrity_constraint_violation OR check_violation OR not_null_violation
       OR unique_violation OR foreign_key_violation THEN
    GET STACKED DIAGNOSTICS nom = CONSTRAINT_NAME;
    RETURN format('refusé  %-55s -> %s', regle, coalesce(nullif(nom, ''), SQLERRM));
END $$;

-- Données de départ : deux utilisateurs, une catégorie et une carte chacun
INSERT INTO users (id, first_name, last_name, email, password_hash) OVERRIDING SYSTEM VALUE VALUES
  (1001, 'Ana', 'A', 'ana@exemple.fr', 'hash'), (1002, 'Bob', 'B', 'bob@exemple.fr', 'hash');
INSERT INTO categories (id, user_id, name, color) OVERRIDING SYSTEM VALUE VALUES
  (2001, 1001, 'Bases de données', '#3366cc'), (2002, 1002, 'Réseau', '#cc3366');
INSERT INTO cards (id, user_id, category_id, url, domain, title, kind, content) OVERRIDING SYSTEM VALUE VALUES
  (3001, 1001, 2001, 'https://www.postgresql.org/docs/', 'www.postgresql.org', 'Docs PostgreSQL', 'documentation', 'Texte'),
  (3002, 1002, NULL, 'https://exemple.fr/reseau', 'exemple.fr', 'Réseau', 'article', 'Texte');
INSERT INTO generations (id, user_id, kind, title, provider, model) OVERRIDING SYSTEM VALUE VALUES
  (4001, 1001, 'summary', 'Résumé', 'groq', 'openai/gpt-oss-120b');
INSERT INTO generation_sources VALUES (4001, 1001, 3001, 0);
INSERT INTO sections VALUES (4001, 0, 'Introduction', 'Contenu');

SELECT r AS resultat FROM (VALUES
  (pg_temp.essai('email déjà utilisé',            $q$INSERT INTO users (first_name, last_name, email, password_hash) VALUES ('X','Y','ana@exemple.fr','h')$q$)),
  (pg_temp.essai('email avec majuscules',          $q$INSERT INTO users (first_name, last_name, email, password_hash) VALUES ('X','Y','Ana@exemple.fr','h')$q$)),
  (pg_temp.essai('email NULL',                     $q$INSERT INTO users (first_name, last_name, email, password_hash) VALUES ('X','Y',NULL,'h')$q$)),
  (pg_temp.essai('nom de catégorie en double',     $q$INSERT INTO categories (user_id, name) VALUES (1001, 'Bases de données')$q$)),
  (pg_temp.essai('couleur hors format #rrggbb',    $q$INSERT INTO categories (user_id, name, color) VALUES (1001, 'Autre', 'rouge')$q$)),
  (pg_temp.essai('même URL deux fois',             $q$INSERT INTO cards (user_id, url, domain, title, kind, content) VALUES (1001, 'https://www.postgresql.org/docs/', 'www.postgresql.org', 'T', 'article', 'x')$q$)),
  (pg_temp.essai('type de carte inconnu',          $q$INSERT INTO cards (user_id, url, domain, title, kind, content) VALUES (1001, 'https://a.fr/1', 'a.fr', 'T', 'podcast', 'x')$q$)),
  (pg_temp.essai('contenu vide',                   $q$INSERT INTO cards (user_id, url, domain, title, kind, content) VALUES (1001, 'https://a.fr/2', 'a.fr', 'T', 'article', '')$q$)),
  (pg_temp.essai('contenu de plus de 100 000 car.', $q$INSERT INTO cards (user_id, url, domain, title, kind, content) VALUES (1001, 'https://a.fr/3', 'a.fr', 'T', 'article', repeat('a', 100001))$q$)),
  (pg_temp.essai('URL avec fragment #',            $q$INSERT INTO cards (user_id, url, domain, title, kind, content) VALUES (1001, 'https://a.fr/4#x', 'a.fr', 'T', 'article', 'x')$q$)),
  (pg_temp.essai('position négative',              $q$UPDATE cards SET pos_x = -1 WHERE id = 3001$q$)),
  (pg_temp.essai('carte dans la catégorie d''un autre', $q$UPDATE cards SET category_id = 2002 WHERE id = 3001$q$)),
  (pg_temp.essai('carte d''un utilisateur inexistant', $q$INSERT INTO cards (user_id, url, domain, title, kind, content) VALUES (9999, 'https://a.fr/5', 'a.fr', 'T', 'article', 'x')$q$)),
  (pg_temp.essai('génération de type inconnu',     $q$INSERT INTO generations (user_id, kind, title, provider, model) VALUES (1001, 'quiz', 'T', 'groq', 'm')$q$)),
  (pg_temp.essai('source : carte d''un autre utilisateur', $q$INSERT INTO generation_sources VALUES (4001, 1001, 3002, 1)$q$)),
  (pg_temp.essai('source : même position deux fois', $q$INSERT INTO generation_sources VALUES (4001, 1001, 3001, 0)$q$)),
  (pg_temp.essai('source : position hors 0..9',    $q$INSERT INTO generation_sources VALUES (4001, 1001, 3001, 10)$q$)),
  (pg_temp.essai('section : même position deux fois', $q$INSERT INTO sections VALUES (4001, 0, 'Autre', 'Contenu')$q$)),
  (pg_temp.essai('section au titre vide',          $q$INSERT INTO sections VALUES (4001, 1, '   ', 'Contenu')$q$)),
  (pg_temp.essai('clé LLM en http://',             $q$INSERT INTO user_llm_keys (user_id, is_active, base_url, model, key_ciphertext, key_iv, key_tag, key_last4) VALUES (1001, true, 'http://api.exemple.fr', 'm', '\x00', '\x000000000000000000000000', '\x00000000000000000000000000000000', '1234')$q$)),
  (pg_temp.essai('domaine bloqué en majuscules',   $q$INSERT INTO blocked_domains VALUES ('X.COM', 'raison')$q$))
) AS t(r);

-- Supprimer une catégorie déclasse ses cartes sans les supprimer (ON DELETE SET NULL (category_id))
DELETE FROM categories WHERE id = 2001;
SELECT id, category_id, user_id FROM cards WHERE id = 3001;

ROLLBACK;
