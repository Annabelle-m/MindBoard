-- A-11 et A-12 : progression des cours et exercices, ajoutés à une base déjà créée sans toucher aux données existantes.
-- À exécuter une fois, avec le rôle propriétaire.
-- docker compose exec -T db psql -U mindboard_owner -d mindboard -v ON_ERROR_STOP=1 < db/maj/A-11-A-12-cours.sql

BEGIN;

-- ---------------------------------------------------------------------------
-- Suivre un cours (A-11, A-12) : progression de lecture, exercices et réponses
-- ---------------------------------------------------------------------------
CREATE TABLE course_progress (
  generation_id bigint PRIMARY KEY,
  user_id       bigint NOT NULL,
  -- Part du cours déjà lue, en pour cent. Ne recule jamais (A-11)
  progress      smallint NOT NULL,
  viewed_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT course_progress_generation_fk FOREIGN KEY (generation_id, user_id)
    REFERENCES generations (id, user_id) ON DELETE CASCADE,
  CONSTRAINT course_progress_range CHECK (progress BETWEEN 0 AND 100)
);

CREATE INDEX course_progress_recent_idx ON course_progress (user_id, viewed_at DESC);

-- Exercices d'un cours, écrits par l'IA une fois pour toutes
CREATE TABLE exercises (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  generation_id bigint NOT NULL,
  user_id       bigint NOT NULL,
  position      smallint NOT NULL,
  kind          text NOT NULL,
  question      text NOT NULL,
  -- Réponse attendue, montrée seulement après une tentative
  solution      text NOT NULL,
  -- Pour un exercice de code : langage, code de départ, et préparation exécutée avant (tables d'un exercice SQL)
  language      text,
  starter       text,
  setup         text,
  CONSTRAINT exercises_id_user_key  UNIQUE (id, user_id),
  CONSTRAINT exercises_position_key UNIQUE (generation_id, position),
  CONSTRAINT exercises_generation_fk FOREIGN KEY (generation_id, user_id)
    REFERENCES generations (id, user_id) ON DELETE CASCADE,
  CONSTRAINT exercises_position_check CHECK (position BETWEEN 0 AND 9),
  CONSTRAINT exercises_kind_check     CHECK (kind IN ('choice', 'text', 'code')),
  CONSTRAINT exercises_question_len   CHECK (char_length(btrim(question)) BETWEEN 1 AND 5000),
  CONSTRAINT exercises_solution_len   CHECK (char_length(btrim(solution)) BETWEEN 1 AND 10000),
  -- Un langage pour le code, et seulement pour lui
  CONSTRAINT exercises_language_check CHECK ((kind = 'code') = (language IS NOT NULL)),
  CONSTRAINT exercises_code_only      CHECK (kind = 'code' OR (starter IS NULL AND setup IS NULL))
);

-- Choix d'un exercice à choix : une ligne par réponse possible
CREATE TABLE exercise_options (
  exercise_id bigint NOT NULL REFERENCES exercises (id) ON DELETE CASCADE,
  position    smallint NOT NULL,
  content     text NOT NULL,
  is_correct  boolean NOT NULL,
  CONSTRAINT exercise_options_pkey           PRIMARY KEY (exercise_id, position),
  CONSTRAINT exercise_options_position_check CHECK (position BETWEEN 0 AND 7),
  CONSTRAINT exercise_options_content_len    CHECK (char_length(btrim(content)) BETWEEN 1 AND 1000)
);

-- Réponses de l'utilisateur et leur correction. Toutes sont gardées : on peut recommencer
CREATE TABLE exercise_attempts (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  exercise_id bigint NOT NULL,
  user_id     bigint NOT NULL,
  -- Texte ou code. Pour un exercice à choix : positions cochées, séparées par des virgules
  answer      text NOT NULL,
  verdict     text NOT NULL,
  feedback    text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT exercise_attempts_exercise_fk FOREIGN KEY (exercise_id, user_id)
    REFERENCES exercises (id, user_id) ON DELETE CASCADE,
  CONSTRAINT exercise_attempts_answer_len    CHECK (char_length(btrim(answer)) BETWEEN 1 AND 10000),
  CONSTRAINT exercise_attempts_verdict_check CHECK (verdict IN ('correct', 'partial', 'incorrect')),
  CONSTRAINT exercise_attempts_feedback_len  CHECK (char_length(btrim(feedback)) BETWEEN 1 AND 5000)
);

CREATE INDEX exercise_attempts_exercise_idx ON exercise_attempts (exercise_id, id DESC);

GRANT SELECT, INSERT                 ON course_progress    TO veille_api;
GRANT UPDATE (progress, viewed_at)   ON course_progress    TO veille_api;
GRANT SELECT, INSERT                 ON exercises          TO veille_api;
GRANT SELECT, INSERT                 ON exercise_options   TO veille_api;
GRANT SELECT, INSERT                 ON exercise_attempts  TO veille_api;

COMMIT;
