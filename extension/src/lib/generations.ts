// Lecture des résumés et cours (B-09).
// Routes : GET /generations?card_id=, GET /generations/:id (docs/api.md).
import { api } from './api';
import type { GenerationKind } from './generate';

export interface GenerationSummary {
  id: number;
  kind: GenerationKind;
  title: string;
  provider: string;
  model: string;
  created_at: string;
}

export interface Generation extends GenerationSummary {
  /** Triées par position. Une carte supprimée disparaît des sources : il peut y avoir des trous dans les positions. */
  sources: { position: number; card_id: number; url: string; title: string }[];
  sections: { position: number; title: string; content: string }[];
}

export function generationKindLabel(kind: GenerationKind): string {
  return kind === 'course' ? 'Cours' : 'Résumé';
}

export async function getGeneration(id: number): Promise<Generation> {
  return (await api<{ generation: Generation }>(`/generations/${id}`)).generation;
}

/** Résumés et cours dont la carte est une source, les plus récents d'abord (ordre de l'API). */
export async function listGenerations(cardId: number): Promise<GenerationSummary[]> {
  return (await api<{ generations: GenerationSummary[] }>(`/generations?card_id=${encodeURIComponent(cardId)}`)).generations;
}

/** Date lisible en français, dans le fuseau du navigateur. */
export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}
