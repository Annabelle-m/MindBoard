// Enregistrement de la page courante en carte (B-04) : POST /cards et GET /categories de docs/api.md.
import { api, ApiError, NetworkError } from './api';
import { rememberImage } from './card-images';
import { UnsupportedPageError, type Extracted, type Kind } from './page-support';

export interface Category {
  id: number;
  name: string;
  color: string;
  card_count: number;
  created_at: string;
}

export type SaveResult = { status: 'saved'; cardId: number } | { status: 'exists'; cardId: number };

export async function listCategories(): Promise<Category[]> {
  return (await api<{ categories: Category[] }>('/categories')).categories;
}

/** Enregistre la page. Un 409 n'est pas une erreur : la page est déjà une carte, on renvoie son identifiant. */
export async function saveCard(page: Extracted, choice: { kind: Kind; categoryId: number | null }): Promise<SaveResult> {
  const body = {
    url: page.url,
    title: page.title,
    kind: choice.kind,
    content: page.content,
    ...(choice.categoryId !== null && { category_id: choice.categoryId }),
  };
  try {
    const { card } = await api<{ card: { id: number } }>('/cards', { method: 'POST', body });
    await rememberImage(page.url, page.image);
    return { status: 'saved', cardId: card.id };
  } catch (e) {
    if (e instanceof ApiError && e.code === 'CARD_EXISTS') {
      await rememberImage(page.url, page.image); // carte enregistrée avant les images : elle en reçoit une
      const cardId = (e.details as { card_id: number }).card_id;
      // Vidéo enregistrée sans sa transcription : la carte existante est complétée (extraction CA-10)
      if (page.transcript) await api(`/cards/${cardId}/content`, { method: 'PUT', body: { content: page.content } });
      return { status: 'exists', cardId };
    }
    throw e;
  }
}

/** Page du whiteboard centrée sur une carte (le paramètre est lu par B-05). */
/** Accueil, sur cet article du fil d'attente (popup CA-10). */
export function queueLink(cardId: number): string {
  return `home.html?card=${cardId}`;
}

export function cardLink(cardId: number): string {
  return `whiteboard.html?card=${cardId}`;
}

/** Bibliothèque ouverte sur un article, mis en évidence (popup CA-10). */
export function libraryLink(cardId: number): string {
  return `library.html?card=${cardId}`;
}

export function saveErrorMessage(error: unknown): string {
  if (error instanceof UnsupportedPageError) return "Page non prise en charge : impossible d'en lire le contenu.";
  if (error instanceof NetworkError) return error.message;
  if (!(error instanceof ApiError)) return 'Erreur inattendue, réessayez.';
  if (error.code === 'DOMAIN_BLOCKED') return 'Ce site est bloqué : son contenu ne peut pas être enregistré.';
  if (error.status === 413) return 'Page trop volumineuse pour être enregistrée.';
  if (error.status === 404) return "La catégorie choisie n'existe plus. Rouvrez le popup.";
  return error.message;
}
