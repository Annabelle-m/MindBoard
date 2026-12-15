-- A-06 / R-01 · Une erreur après la première écriture d'une génération annule tout.
-- Exécuté avec le rôle veille_api. Scénario : un cours tiré de deux cartes, dont la
-- deuxième section a un titre vide (refusé par sections_title_len).
\set ON_ERROR_STOP off

-- Préparation (validée) : un utilisateur et deux cartes
BEGIN;
INSERT INTO users (first_name, last_name, email, password_hash)
  VALUES ('Recette', 'Transaction', 'recette.transaction@exemple.fr', 'hash');
INSERT INTO cards (user_id, url, domain, title, kind, content)
  SELECT id, 'https://exemple.fr/' || n, 'exemple.fr', 'Carte ' || n, 'article', 'Texte ' || n
  FROM users, generate_series(1, 2) AS n WHERE email = 'recette.transaction@exemple.fr';
COMMIT;

SELECT (SELECT count(*) FROM generations) AS generations_avant,
       (SELECT count(*) FROM generation_sources) AS sources_avant,
       (SELECT count(*) FROM sections) AS sections_avant;

-- La transaction de la génération : la 4e écriture échoue
BEGIN;
WITH u AS (SELECT id FROM users WHERE email = 'recette.transaction@exemple.fr')
INSERT INTO generations (user_id, kind, title, provider, model)
  SELECT id, 'course', 'Cours de recette', 'groq', 'openai/gpt-oss-120b' FROM u;
INSERT INTO generation_sources (generation_id, user_id, card_id, position)
  SELECT g.id, g.user_id, c.id, row_number() OVER (ORDER BY c.id) - 1
  FROM generations g JOIN cards c ON c.user_id = g.user_id
  WHERE g.title = 'Cours de recette';
INSERT INTO sections (generation_id, position, title, content)
  SELECT id, 0, 'Objectifs', 'Comprendre les transactions' FROM generations WHERE title = 'Cours de recette';
INSERT INTO sections (generation_id, position, title, content)
  SELECT id, 1, '', 'Titre vide : refusé' FROM generations WHERE title = 'Cours de recette';
COMMIT;  -- transaction en échec : PostgreSQL répond ROLLBACK

SELECT (SELECT count(*) FROM generations) AS generations_apres,
       (SELECT count(*) FROM generation_sources) AS sources_apres,
       (SELECT count(*) FROM sections) AS sections_apres;

-- Nettoyage (en cascade : cartes de l'utilisateur de recette). veille_api n'a pas le droit
-- DELETE sur users : le nettoyage est fait par le script appelant avec le rôle propriétaire.
