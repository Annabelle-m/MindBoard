// Logique du whiteboard sans DOM : appels à l'API (docs/api.md) et calculs d'affichage.
import { api, ApiError, NetworkError } from './api';
import type { Kind } from './page-support';
import type { Category } from './save-card';

export type { Category };
export interface Card {
  id: number;
  url: string;
  domain: string;
  title: string;
  kind: Kind;
  category_id: number | null;
  pos_x: number;
  pos_y: number;
  created_at: string;
}

/** Couleur des cartes non rangées (spec whiteboard CA-1). */
export const GRAY = '#9ca3af';

const KIND_LABELS: Record<Kind, string> = { article: 'Article', documentation: 'Documentation', video: 'Vidéo', post: 'Post' };
export const kindLabel = (kind: Kind) => KIND_LABELS[kind] ?? kind;

export async function listCards(): Promise<Card[]> {
  return (await api<{ cards: Card[] }>('/cards')).cards;
}

export async function deleteCard(id: number): Promise<void> {
  await api(`/cards/${id}`, { method: 'DELETE' });
}

export function cardColor(card: Card, categories: Category[]): string {
  return categories.find((c) => c.id === card.category_id)?.color ?? GRAY;
}

/** Taille de la surface : la carte la plus éloignée plus une marge, au moins 2000 × 1200. */
export function surfaceSize(cards: Card[]): { width: number; height: number } {
  const MARGIN = 600;
  return {
    width: Math.max(2000, ...cards.map((c) => c.pos_x + MARGIN)),
    height: Math.max(1200, ...cards.map((c) => c.pos_y + MARGIN)),
  };
}

/** URL utilisable dans un lien : http ou https seulement (l'API le garantit déjà, on ne s'y fie pas). */
export function safeHref(url: string): string | null {
  try {
    const parsed = new URL(url);
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}

export function boardErrorMessage(error: unknown): string {
  if (error instanceof NetworkError) return error.message;
  if (!(error instanceof ApiError)) return 'Erreur inattendue, réessayez.';
  if (error.status === 404) return "Cet élément n'existe plus. Rechargez la page.";
  return error.message;
}
