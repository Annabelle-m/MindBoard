// Langue des résumés et des cours (génération CA-34 à CA-36) : routes /me/language de docs/api.md.
import { api } from './api';

export type Language = 'fr' | 'en' | 'es' | 'de' | 'it';
export const LANGUAGES: [Language, string][] = [['fr', 'Français'], ['en', 'Anglais'], ['es', 'Espagnol'], ['de', 'Allemand'], ['it', 'Italien']];

export const languageName = (language: Language): string => LANGUAGES.find(([value]) => value === language)?.[1].toLowerCase() ?? language;

export async function getLanguage(): Promise<Language> {
  return (await api<{ language: Language }>('/me/language')).language;
}

export async function setLanguage(language: Language): Promise<void> {
  await api('/me/language', { method: 'PUT', body: { language } });
}

// Titres fixes des phases d'un cours, dans chaque langue : les mêmes que COURSE_TITLES de l'API (CA-35).
const heading = (...names: string[]) => new RegExp(`^(${names.join('|')})(?!\\p{L})`, 'iu');
export const COURSE_SECTIONS = {
  scenario: heading('mise en situation', 'case study', 'caso práctico', 'fallbeispiel', 'caso pratico'),
  exercises: heading('exercices?', 'exercises?', 'ejercicios?', 'übungen', 'esercizi'),
  answers: heading('corrigés?', 'answers?', 'soluciones', 'lösungen', 'soluzioni'),
};
