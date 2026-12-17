// « Résumer » et « Cours » depuis le popup (B-08) : la page est enregistrée si besoin, puis POST /generations.
// La génération peut durer plusieurs dizaines de secondes : elle tourne en arrière-plan (background.ts),
// pour continuer si l'utilisateur ferme le popup, et ouvre le résultat dans un onglet à la fin.
import { api, ApiError, llmQuotaMessage } from './api';
import type { Extracted, Kind } from './page-support';
import type { TextOptions } from './level';
import { saveCard, saveErrorMessage } from './save-card';

export type GenerationKind = 'summary' | 'course';

export interface GenerateRequest {
  page: Extracted;
  kind: GenerationKind;
  /** Niveau, et longueur d'un résumé. */
  options?: TextOptions;
  /** Type de carte choisi dans le popup, utilisé si la page n'est pas encore enregistrée. */
  cardKind: Kind;
  categoryId: number | null;
}

export type GenerateResponse =
  | { status: 'done'; generationId: number }
  | { status: 'busy' }
  | { status: 'error'; message: string };

export async function generateFromPage(
  page: Extracted,
  choice: { kind: GenerationKind; options?: TextOptions; cardKind: Kind; categoryId: number | null },
): Promise<{ generationId: number; cardId: number }> {
  // Page nouvelle : carte créée ; page déjà enregistrée (409) : carte existante (popup CA-5).
  const { cardId } = await saveCard(page, { kind: choice.cardKind, categoryId: choice.categoryId });
  const { generation } = await api<{ generation: { id: number } }>('/generations', {
    method: 'POST',
    body: { kind: choice.kind, ...choice.options, card_ids: [cardId] },
  });
  return { generationId: generation.id, cardId };
}

export function generationLink(id: number): string {
  return `generation.html?id=${id}`;
}

export function generateErrorMessage(error: unknown): string {
  const quota = llmQuotaMessage(error);
  if (quota) return quota;
  if (error instanceof ApiError && error.status === 503) return "Les services d'IA sont indisponibles, réessayez plus tard";
  return saveErrorMessage(error);
}

/**
 * Chrome arrête un service worker inactif depuis 30 s, ou dont une réponse fetch() met plus de 30 s à arriver.
 * Chaque appel à une API de l'extension remet ces compteurs à zéro : on en fait un toutes les 20 s.
 */
export async function withKeepAlive<T>(promise: Promise<T>): Promise<T> {
  const timer = setInterval(() => void chrome.runtime.getPlatformInfo(), 20_000);
  try {
    return await promise;
  } finally {
    clearInterval(timer);
  }
}

/** Une génération à la fois par page : un deuxième clic, même après réouverture du popup, n'envoie rien (CA-6). */
export function createRunner(deps: {
  generate: (request: GenerateRequest) => Promise<{ generationId: number; cardId: number }>;
  openTab: (path: string) => void | Promise<unknown>;
}) {
  const running = new Map<string, GenerationKind>();
  return {
    busy: (url: string): GenerationKind | null => running.get(url) ?? null,
    async start(request: GenerateRequest): Promise<GenerateResponse> {
      if (running.has(request.page.url)) return { status: 'busy' };
      running.set(request.page.url, request.kind);
      try {
        const { generationId } = await deps.generate(request);
        await deps.openTab(generationLink(generationId));
        return { status: 'done', generationId };
      } catch (e) {
        return { status: 'error', message: generateErrorMessage(e) };
      } finally {
        running.delete(request.page.url);
      }
    },
  };
}
