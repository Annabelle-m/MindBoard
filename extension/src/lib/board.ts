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
  if (error.code === 'CATEGORY_EXISTS') return 'Une catégorie porte déjà ce nom.';
  if (error.status === 400 && Array.isArray(error.details)) {
    const fields = error.details.map((d) => d?.field);
    if (fields.includes('name')) return 'Le nom doit faire de 1 à 50 caractères.';
    if (fields.includes('color')) return 'La couleur doit être au format #rrggbb.';
  }
  return error.message;
}

// --- B-06 : déplacement ---

export interface Position {
  pos_x: number;
  pos_y: number;
}

const MAX_POS = 100_000; // bornes de pos_x et pos_y dans le contrat d'API
const clamp = (v: number) => Math.min(MAX_POS, Math.max(0, Math.round(v)));

export function dragPosition(start: Position, delta: { dx: number; dy: number }): Position {
  return { pos_x: clamp(start.pos_x + delta.dx), pos_y: clamp(start.pos_y + delta.dy) };
}

/** En dessous de 4 px, on considère un clic (ouvrir le détail) et non un déplacement. */
export function isDrag(delta: { dx: number; dy: number }): boolean {
  return Math.hypot(delta.dx, delta.dy) >= 4;
}

export async function moveCard(id: number, position: Position): Promise<Card> {
  return (await api<{ card: Card }>(`/cards/${id}`, { method: 'PATCH', body: position })).card;
}

/** Taille d'une carte (.card dans styles.css) et espace entre deux cartes rangées. */
const CARD = { width: 240, height: 216, gap: 24 };

/** Rangement automatique : une colonne par catégorie, dans l'ordre reçu, puis les cartes non rangées ; les plus récentes en haut. */
export function tidyPositions(cards: Card[], categories: Category[]): Map<number, Position> {
  const known = new Set(categories.map((c) => c.id));
  const columns = [
    ...categories.map((category) => cards.filter((c) => c.category_id === category.id)),
    cards.filter((c) => c.category_id === null || !known.has(c.category_id)),
  ].filter((column) => column.length > 0);
  const positions = new Map<number, Position>();
  columns.forEach((column, x) => {
    const newestFirst = [...column].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
    newestFirst.forEach((card, y) => positions.set(card.id, { pos_x: x * (CARD.width + CARD.gap), pos_y: y * (CARD.height + CARD.gap) }));
  });
  return positions;
}

/** Vrai si une carte en cache une autre en grande partie (les nouvelles cartes arrivent toutes en haut à gauche). */
export function overlaps(cards: Card[]): boolean {
  return cards.some((a, i) => cards.slice(i + 1).some((b) =>
    Math.abs(a.pos_x - b.pos_x) < CARD.width / 2 && Math.abs(a.pos_y - b.pos_y) < CARD.height / 2));
}

// --- B-07 : catégories ---

/** Filtre du whiteboard : toutes les cartes, les non rangées, ou une catégorie. */
export type Filter = 'all' | 'none' | number;

export function filterCards(cards: Card[], filter: Filter): Card[] {
  if (filter === 'all') return cards;
  if (filter === 'none') return cards.filter((c) => c.category_id === null);
  return cards.filter((c) => c.category_id === filter);
}

export function countCards(cards: Card[]): { all: number; none: number; byCategory: Map<number, number> } {
  const byCategory = new Map<number, number>();
  for (const c of cards) if (c.category_id !== null) byCategory.set(c.category_id, (byCategory.get(c.category_id) ?? 0) + 1);
  return { all: cards.length, none: cards.filter((c) => c.category_id === null).length, byCategory };
}

/** Ce que fait l'API quand on supprime une catégorie : ses cartes restent, sans catégorie. */
export function uncategorize(cards: Card[], categoryId: number): Card[] {
  return cards.map((c) => (c.category_id === categoryId ? { ...c, category_id: null } : c));
}

export async function createCategory(fields: { name: string; color?: string }): Promise<Category> {
  return (await api<{ category: Category }>('/categories', { method: 'POST', body: fields })).category;
}

export async function updateCategory(id: number, fields: { name?: string; color?: string }): Promise<Category> {
  return (await api<{ category: Category }>(`/categories/${id}`, { method: 'PATCH', body: fields })).category;
}

export async function deleteCategory(id: number): Promise<void> {
  await api(`/categories/${id}`, { method: 'DELETE' });
}

export async function renameCard(cardId: number, title: string): Promise<Card> {
  return (await api<{ card: Card }>(`/cards/${cardId}`, { method: 'PATCH', body: { title } })).card;
}

export async function setCardCategory(cardId: number, categoryId: number | null): Promise<Card> {
  return (await api<{ card: Card }>(`/cards/${cardId}`, { method: 'PATCH', body: { category_id: categoryId } })).card;
}
