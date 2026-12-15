// Clé LLM personnelle (B-11, spec docs/specs/cle-api.md, CA-7) : GET, PUT et DELETE /me/llm-key.
// La clé part directement à l'API, qui la chiffre ; l'extension ne la conserve jamais (ni storage, ni variable globale).
import { api, ApiError, NetworkError } from './api';

/** Clé telle que l'API la renvoie : jamais la clé elle-même, seulement ses 4 derniers caractères. */
export interface LlmKey {
  base_url: string;
  model: string;
  key_last4: string;
  updated_at: string;
}

export interface LlmKeyInput {
  base_url: string;
  model: string;
  api_key: string;
}

/** null si l'utilisateur n'a pas de clé (404). */
export async function getLlmKey(): Promise<LlmKey | null> {
  try {
    return (await api<{ llm_key: LlmKey }>('/me/llm-key')).llm_key;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

/** Crée ou remplace la clé. Les espaces autour de l'URL et du modèle sont retirés ; la clé est envoyée telle quelle. */
export async function saveLlmKey(input: LlmKeyInput): Promise<LlmKey> {
  const body = { base_url: input.base_url.trim(), model: input.model.trim(), api_key: input.api_key };
  return (await api<{ llm_key: LlmKey }>('/me/llm-key', { method: 'PUT', body })).llm_key;
}

/** Une clé déjà supprimée (404, depuis un autre navigateur par exemple) n'est pas une erreur. */
export async function deleteLlmKey(): Promise<void> {
  try {
    await api('/me/llm-key', { method: 'DELETE' });
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 404)) throw e;
  }
}

export function maskedKey(last4: string): string {
  return `••••${last4}`;
}

const FIELD_MESSAGES: Record<string, string> = {
  base_url: "L'URL doit commencer par https:// et ne contenir ni identifiant, ni « ? », ni « # ».",
  model: 'Le modèle doit faire de 1 à 200 caractères.',
  api_key: 'La clé doit faire de 8 à 500 caractères, sans espace ni accent.',
};

export function llmKeyErrorMessage(error: unknown): string {
  if (error instanceof NetworkError) return error.message;
  if (!(error instanceof ApiError)) return 'Erreur inattendue, réessayez.';
  if (error.status === 401) return 'Session expirée : reconnectez-vous depuis le popup.';
  const details = error.details;
  if (error.status === 400 && Array.isArray(details)) {
    const messages = Object.keys(FIELD_MESSAGES)
      .filter((field) => details.some((d: { field?: string }) => d?.field === field))
      .map((field) => FIELD_MESSAGES[field]);
    if (messages.length) return messages.join(' ');
  }
  return error.message;
}
