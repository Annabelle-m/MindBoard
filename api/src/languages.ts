import type { Pool } from 'pg';

/** Langues des résumés et des cours, les mêmes que users_language_check et generations_language_check (génération CA-34). */
export const LANGUAGES = ['fr', 'en', 'es', 'de', 'it'] as const;
export type Language = (typeof LANGUAGES)[number];

export const LANGUAGE_NAMES: Record<Language, string> = { fr: 'français', en: 'anglais', es: 'espagnol', de: 'allemand', it: 'italien' };

/** Titres des phases d'un cours : fixes dans chaque langue, pour les contrôler ici et les reconnaître dans l'extension (CA-35). */
export interface CourseTitles {
  objectives: string;
  explanation: string;
  scenario: string;
  exercises: string;
  answers: string;
  takeaways: string;
  /** Début d'un passage ajouté par l'IA, absent des sources. */
  addition: string;
}

export const COURSE_TITLES: Record<Language, CourseTitles> = {
  fr: { objectives: 'Objectifs', explanation: 'Explication', scenario: 'Mise en situation', exercises: 'Exercices', answers: 'Corrigés', takeaways: 'Points à retenir', addition: 'Complément' },
  en: { objectives: 'Objectives', explanation: 'Explanation', scenario: 'Case study', exercises: 'Exercises', answers: 'Answers', takeaways: 'Key takeaways', addition: 'Addition' },
  es: { objectives: 'Objetivos', explanation: 'Explicación', scenario: 'Caso práctico', exercises: 'Ejercicios', answers: 'Soluciones', takeaways: 'Puntos clave', addition: 'Complemento' },
  de: { objectives: 'Lernziele', explanation: 'Erklärung', scenario: 'Fallbeispiel', exercises: 'Übungen', answers: 'Lösungen', takeaways: 'Das Wichtigste', addition: 'Ergänzung' },
  it: { objectives: 'Obiettivi', explanation: 'Spiegazione', scenario: 'Caso pratico', exercises: 'Esercizi', answers: 'Soluzioni', takeaways: 'Punti chiave', addition: 'Integrazione' },
};

export async function readLanguage(pool: Pool, userId: number): Promise<Language> {
  const { rows } = await pool.query<{ language: Language }>('SELECT language FROM users WHERE id = $1', [userId]);
  return rows[0]!.language;
}
