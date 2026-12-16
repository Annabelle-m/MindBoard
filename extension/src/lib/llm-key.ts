// Clés LLM personnelles (B-11, spec docs/specs/cle-api.md, CA-7 et CA-16) : /me/llm-keys.
// La clé part directement à l'API, qui la chiffre ; l'extension ne la conserve jamais (ni storage, ni variable globale).
import { api, ApiError, NetworkError } from './api';

/** Clé telle que l'API la renvoie : jamais la clé elle-même, seulement ses 4 derniers caractères. */
export interface LlmKey {
  id: number;
  base_url: string;
  model: string;
  key_last4: string;
  active: boolean;
  updated_at: string;
}

export interface LlmKeyInput {
  base_url: string;
  model: string;
  api_key: string;
}

export async function listLlmKeys(): Promise<LlmKey[]> {
  return (await api<{ llm_keys: LlmKey[] }>('/me/llm-keys')).llm_keys;
}

/** Ajoute une clé, qui devient la clé utilisée. Les espaces autour de l'URL et du modèle sont retirés ; la clé est envoyée telle quelle. */
export async function addLlmKey(input: LlmKeyInput): Promise<LlmKey> {
  const body = { base_url: input.base_url.trim(), model: input.model.trim(), api_key: input.api_key };
  return (await api<{ llm_key: LlmKey }>('/me/llm-keys', { method: 'POST', body })).llm_key;
}

/** Utilise cette clé, ou la garde sans l'utiliser (CA-14, CA-15). */
export async function setLlmKeyActive(id: number, active: boolean): Promise<void> {
  await api(`/me/llm-keys/${id}`, { method: 'PATCH', body: { active } });
}

/** Une clé déjà supprimée (404, depuis un autre navigateur par exemple) n'est pas une erreur. */
export async function deleteLlmKey(id: number): Promise<void> {
  try {
    await api(`/me/llm-keys/${id}`, { method: 'DELETE' });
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
