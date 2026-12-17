// Recommandations de l'accueil (A-09) : routes /recommendations de docs/api.md.
import { api, ApiError, llmQuotaMessage } from './api';
import { boardErrorMessage } from './board';
import type { Kind } from './page-support';

export interface Recommendation {
  id: number;
  preference_id: number;
  /** Centre d'intérêt qui a mené à ce lien. */
  subject: string;
  url: string;
  title: string;
  kind: Kind;
  reason: string;
  created_at: string;
}

export interface Recommendations {
  recommendations: Recommendation[];
  /** Nombre de centres d'intérêt renseignés. */
  preferences: number;
  /** Nombre de ceux dont les propositions sont à renouveler. */
  due: number;
}

export const loadRecommendations = () => api<Recommendations>('/recommendations');

/** Une trentaine de secondes au plus : recherches puis choix de l'IA. */
export const refreshRecommendations = () => api<Recommendations>('/recommendations/refresh', { method: 'POST' });

export async function answerRecommendation(id: number, status: 'accepted' | 'dismissed'): Promise<void> {
  await api(`/recommendations/${id}`, { method: 'PATCH', body: { status } });
}

export function recommendationErrorMessage(error: unknown): string {
  const quota = llmQuotaMessage(error);
  if (quota) return quota;
  if (error instanceof ApiError && error.status === 503) {
    return `Les ${error.code === 'SEARCH_UNAVAILABLE' ? 'recherches' : "services d'IA"} sont indisponibles, réessayez plus tard.`;
  }
  return boardErrorMessage(error);
}
