-- A-09 : langue des résumés et des cours, et sites vérifiés des recommandations, sans toucher aux données existantes.
-- À exécuter une fois, avec le rôle propriétaire, après A-09-recommandations.sql.
-- docker compose exec -T db psql -U mindboard_owner -d mindboard -v ON_ERROR_STOP=1 < db/maj/A-09-langue-et-sites.sql

BEGIN;

ALTER TABLE users
  ADD COLUMN language text NOT NULL DEFAULT 'fr',
  ADD CONSTRAINT users_language_check CHECK (language IN ('fr', 'en', 'es', 'de', 'it'));
GRANT UPDATE (language) ON users TO veille_api;

ALTER TABLE generations
  ADD COLUMN language text NOT NULL DEFAULT 'fr',
  ADD CONSTRAINT generations_language_check CHECK (language IN ('fr', 'en', 'es', 'de', 'it'));

-- ---------------------------------------------------------------------------
-- Sites vérifiés : les seuls d'où peut venir une recommandation (A-09). Liste gérée par le propriétaire, lue par l'API
-- Un domaine couvre aussi ses sous-domaines
-- ---------------------------------------------------------------------------
CREATE TABLE trusted_domains (
  domain text PRIMARY KEY,
  -- Qui répond du contenu publié sur ce site
  owner  text NOT NULL,
  CONSTRAINT trusted_domains_format    CHECK (domain = lower(domain) AND domain ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$'),
  CONSTRAINT trusted_domains_owner_len CHECK (char_length(btrim(owner)) BETWEEN 1 AND 100)
);

GRANT SELECT ON trusted_domains TO veille_api;

INSERT INTO trusted_domains (domain, owner) VALUES
  ('wikipedia.org', 'Fondation Wikimedia'),
  ('education.fr', 'Ministère de l''Éducation nationale'),
  ('reseau-canope.fr', 'Réseau Canopé'),
  ('gouv.fr', 'État français'),
  ('hal.science', 'HAL, CNRS'),
  ('archives-ouvertes.fr', 'HAL, CNRS'),
  ('inrae.fr', 'INRAE'),
  ('inria.fr', 'Inria'),
  ('cnrs.fr', 'CNRS'),
  ('cnil.fr', 'CNIL'),
  ('openedition.org', 'OpenEdition'),
  ('persee.fr', 'Persée'),
  ('europa.eu', 'Union européenne'),
  ('unesco.org', 'UNESCO'),
  ('who.int', 'Organisation mondiale de la santé'),
  ('gov.uk', 'Gouvernement du Royaume-Uni'),
  ('nasa.gov', 'NASA'),
  ('nih.gov', 'National Institutes of Health'),
  ('nist.gov', 'NIST'),
  ('cisa.gov', 'CISA'),
  ('mit.edu', 'MIT'),
  ('stanford.edu', 'Université Stanford'),
  ('harvard.edu', 'Université Harvard'),
  ('cmu.edu', 'Université Carnegie-Mellon'),
  ('framatube.org', 'Framasoft'),
  ('capitoledulibre.org', 'Toulibre, conférence Capitole du Libre'),
  ('eff.org', 'Electronic Frontier Foundation'),
  ('acm.org', 'ACM'),
  ('ieee.org', 'IEEE'),
  ('w3.org', 'W3C'),
  ('postgresql.org', 'PostgreSQL Global Development Group'),
  ('mozilla.org', 'Mozilla'),
  ('python.org', 'Python Software Foundation'),
  ('nodejs.org', 'OpenJS Foundation'),
  ('sqlite.org', 'SQLite'),
  ('kubernetes.io', 'Cloud Native Computing Foundation'),
  ('docker.com', 'Docker'),
  ('microsoft.com', 'Microsoft'),
  ('aws.amazon.com', 'Amazon Web Services'),
  ('cloud.google.com', 'Google Cloud'),
  ('blog.google', 'Google'),
  ('github.blog', 'GitHub'),
  ('stackoverflow.blog', 'Stack Overflow'),
  ('cloudflare.com', 'Cloudflare'),
  ('citusdata.com', 'Citus Data, Microsoft'),
  ('dalibo.com', 'Dalibo'),
  ('loxodata.com', 'Loxodata'),
  ('jepsen.io', 'Jepsen'),
  ('lwn.net', 'LWN.net'),
  ('anthropic.com', 'Anthropic'),
  ('openai.com', 'OpenAI'),
  ('lemonde.fr', 'Le Monde'),
  ('radiofrance.fr', 'Radio France'),
  ('franceinfo.fr', 'France Info'),
  ('theconversation.com', 'The Conversation'),
  ('bbc.com', 'BBC'),
  ('bbc.co.uk', 'BBC'),
  ('theguardian.com', 'The Guardian'),
  ('reuters.com', 'Reuters'),
  ('apnews.com', 'Associated Press'),
  ('npr.org', 'NPR'),
  ('smithsonianmag.com', 'Smithsonian Institution'),
  ('nationalgeographic.com', 'National Geographic'),
  ('scientificamerican.com', 'Scientific American'),
  ('nature.com', 'Nature'),
  ('science.org', 'AAAS, Science'),
  ('quantamagazine.org', 'Simons Foundation, Quanta'),
  ('historytoday.com', 'History Today'),
  ('britannica.com', 'Encyclopædia Britannica'),
  ('technologyreview.com', 'MIT Technology Review'),
  ('arstechnica.com', 'Ars Technica'),
  ('wired.com', 'Wired');

COMMIT;
