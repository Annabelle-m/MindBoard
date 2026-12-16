// Cours récents et progression de lecture (A-12) : routes de docs/api.md, spec docs/specs/cours.md.
import { api } from './api';
import type { Language } from './language';

export interface RecentCourse {
  id: number;
  title: string;
  language: Language;
  /** De 0 à 100 : moitié lecture, moitié exercices auxquels on a répondu. */
  progress: number;
  viewed_at: string;
  source: { title: string; url: string } | null;
}

export async function listRecentCourses(): Promise<RecentCourse[]> {
  return (await api<{ courses: RecentCourse[] }>('/courses/recent')).courses;
}

/** Note la consultation et la part lue, que l'API ne fait jamais reculer. Renvoie la progression du cours. */
export async function saveReading(id: number, read: number): Promise<number> {
  return (await api<{ progress: number }>(`/generations/${id}/progress`, { method: 'PUT', body: { read } })).progress;
}

/** Part des parties lues. 100 seulement quand elles le sont toutes (CA-5). */
export const readingOf = (read: number, total: number): number => (total === 0 ? 0 : Math.floor((read / total) * 100));

export const resumeLabel = (progress: number): string => (progress === 0 ? 'Commencer' : progress === 100 ? 'Revoir' : 'Continuer');
