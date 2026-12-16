// Lecture des résumés et cours (B-09) et génération à partir de plusieurs cartes du whiteboard (B-10).
// Routes : GET /generations?card_id=, GET /generations/:id, POST /generations (docs/api.md).
import { api, ApiError } from './api';
import type { Language } from './language';
import { lengthOf, levelOf, type TextOptions } from './level';
import { generateErrorMessage, type GenerationKind } from './generate';

export interface GenerationSummary {
  id: number;
  kind: GenerationKind;
  title: string;
  provider: string;
  model: string;
  /** Langue du texte. */
  language: Language;
  created_at: string;
}

export interface Generation extends GenerationSummary {
  /** Triées par position. Une carte supprimée disparaît des sources : il peut y avoir des trous dans les positions. */
  sources: { position: number; card_id: number; url: string; title: string }[];
  sections: { position: number; title: string; content: string }[];
}

/** Nombre de cartes accepté par POST /generations. */
export const MAX_SOURCES = 10;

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

/** L'ordre de cardIds devient l'ordre des sources (CA-17). */
export async function generateFromCards(kind: GenerationKind, cardIds: number[], options?: TextOptions): Promise<number> {
  const { generation } = await api<{ generation: { id: number } }>('/generations', {
    method: 'POST',
    body: { kind, ...options, card_ids: cardIds },
  });
  return generation.id;
}

/**
 * Même texte dans un autre type, à un autre niveau, à une autre longueur ou dans la langue choisie dans les paramètres, à partir des mêmes cartes. Renvoie l'identifiant de la version à afficher :
 * la plus récente si elle existe déjà (CA-33), sinon une nouvelle (CA-32). L'original n'est jamais modifié.
 */
export async function changeGeneration(original: Generation, kind: GenerationKind, options: TextOptions, language: Language): Promise<number> {
  const cardIds = original.sources.map((source) => source.card_id);
  const candidates = (await listGenerations(cardIds[0]!)).filter((g) => g.kind === kind && levelOf(g.title) === options.level
    && lengthOf(g.title) === (options.length ?? null) && g.language === language);
  for (const { id } of candidates) {
    const { sources } = await getGeneration(id);
    if (sources.length === cardIds.length && sources.every((source, i) => source.card_id === cardIds[i])) return id;
  }
  return generateFromCards(kind, cardIds, options);
}

export function generationsErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 404) {
    return "Une des cartes n'existe plus. Rechargez le whiteboard.";
  }
  return generateErrorMessage(error);
}

/** Date lisible en français, dans le fuseau du navigateur. */
export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

/**
 * Ajoute la carte à la fin de la sélection, ou l'en retire (les suivantes remontent d'un rang).
 * Au-delà de MAX_SOURCES cartes, la sélection ne change pas et `full` vaut true.
 */
export function toggleSelection(selection: number[], id: number): { selection: number[]; full: boolean } {
  if (selection.includes(id)) return { selection: selection.filter((x) => x !== id), full: false };
  if (selection.length >= MAX_SOURCES) return { selection, full: true };
  return { selection: [...selection, id], full: false };
}
