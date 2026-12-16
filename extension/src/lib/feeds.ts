// Mes Favoris (A-10) : routes /subscriptions et /feed de docs/api.md.
import { api, ApiError } from './api';
import { boardErrorMessage } from './board';
export { findFeed, type DetectedFeed } from './feed-detect';

export interface Subscription {
  id: number;
  title: string;
  feed_url: string;
  site_url: string | null;
  kind: 'rss' | 'youtube';
  refreshed_at: string | null;
  created_at: string;
}

export interface FeedItem {
  id: number;
  subscription_id: number;
  /** Titre de l'abonnement. */
  source: string;
  url: string;
  title: string;
  kind: 'article' | 'video';
  published_at: string;
  /** Vrai si le lien est déjà une carte. */
  saved: boolean;
}

export interface Feed {
  items: FeedItem[];
  /** Abonnements à relire. */
  due: number;
  /** Après un rafraîchissement : abonnements dont le flux n'a pas pu être lu. */
  failed?: number[];
}

export const subscribe = async (url: string) =>
  (await api<{ subscription: Subscription }>('/subscriptions', { method: 'POST', body: { url } })).subscription;
export const listSubscriptions = async () => (await api<{ subscriptions: Subscription[] }>('/subscriptions')).subscriptions;
export const unsubscribe = (id: number) => api<void>(`/subscriptions/${id}`, { method: 'DELETE' });
/** Retire un élément du fil : il ne reviendra pas (favoris CA-15). */
export const dismissFeedItem = (id: number) => api<void>(`/feed/${id}`, { method: 'DELETE' });
export const loadFeed = (subscription?: number) => api<Feed>(subscription ? `/feed?subscription=${subscription}` : '/feed');
/** Relit les abonnements à relire, ou tous avec `force` : quelques secondes. */
export const refreshFeed = (force: boolean) => api<Feed>('/subscriptions/refresh', { method: 'POST', body: force ? { force } : {} });

const MESSAGES: Record<string, string> = {
  SUBSCRIPTION_EXISTS: 'Vous êtes déjà abonné à cette source.',
  TOO_MANY_SUBSCRIPTIONS: '20 sources au plus : désabonnez-vous d\'une autre d\'abord.',
  NO_FEED: 'Aucun flux RSS ou Atom à cette adresse.',
  ADDRESS_NOT_ALLOWED: 'Cette adresse ne désigne pas un site public.',
  DOMAIN_BLOCKED: 'Ce site n\'autorise pas la réutilisation de son contenu.',
  FEED_UNAVAILABLE: 'Le site n\'a pas répondu, réessayez plus tard.',
};

export function subscriptionErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (MESSAGES[error.code]) return MESSAGES[error.code]!;
    if (error.status === 400) return 'Adresse invalide. Exemple : https://exemple.fr/feed';
  }
  return boardErrorMessage(error);
}
