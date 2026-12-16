// Exercices d'un cours et leur correction (A-12) : routes de docs/api.md, spec docs/specs/cours.md.
import { api } from './api';

export type Verdict = 'correct' | 'partial' | 'incorrect';
export interface Attempt {
  answer: string;
  /** Positions cochées, pour un exercice à choix. */
  selected: number[];
  verdict: Verdict;
  feedback: string;
  solution: string;
  correct_options: number[];
  created_at: string;
}

export interface Exercise {
  id: number;
  position: number;
  kind: 'choice' | 'text' | 'code';
  question: string;
  options: string[];
  /** Plusieurs bonnes réponses possibles. */
  multiple: boolean;
  language: string | null;
  starter: string | null;
  setup: string | null;
  /** Dernière réponse. La solution n'est connue que là. */
  attempt: Attempt | null;
}

export type Answer = { selected: number[] } | { answer: string; output?: string };

export async function listExercises(generationId: number): Promise<Exercise[]> {
  return (await api<{ exercises: Exercise[] }>(`/generations/${generationId}/exercises`)).exercises;
}

/** Une trentaine de secondes la première fois ; ensuite, l'API renvoie ceux qui existent. */
export async function createExercises(generationId: number): Promise<Exercise[]> {
  return (await api<{ exercises: Exercise[] }>(`/generations/${generationId}/exercises`, { method: 'POST' })).exercises;
}

export async function submitAnswer(exerciseId: number, answer: Answer): Promise<Attempt> {
  return (await api<{ attempt: Attempt }>(`/exercises/${exerciseId}/attempts`, { method: 'POST', body: answer })).attempt;
}

export const VERDICTS: Record<Verdict, string> = { correct: 'Correct', partial: 'Presque', incorrect: 'À revoir' };
