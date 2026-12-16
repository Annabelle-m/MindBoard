// Centres d'intérêt, dans les paramètres (A-09) : routes /preferences de docs/api.md.
import { api, ApiError } from './api';
import { boardErrorMessage } from './board';

export type Frequency = 'daily' | 'weekly' | 'monthly';
export interface Preference {
  id: number;
  name: string;
  frequency: Frequency;
  created_at: string;
}

export const FREQUENCIES: [Frequency, string][] = [['daily', 'Chaque jour'], ['weekly', 'Chaque semaine'], ['monthly', 'Chaque mois']];

export async function listPreferences(): Promise<Preference[]> {
  return (await api<{ preferences: Preference[] }>('/preferences')).preferences;
}

export async function addPreference(name: string, frequency: Frequency): Promise<Preference> {
  return (await api<{ preference: Preference }>('/preferences', { method: 'POST', body: { name, frequency } })).preference;
}

export async function setFrequency(id: number, frequency: Frequency): Promise<void> {
  await api(`/preferences/${id}`, { method: 'PATCH', body: { frequency } });
}

export async function deletePreference(id: number): Promise<void> {
  await api(`/preferences/${id}`, { method: 'DELETE' });
}

export function preferenceErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'PREFERENCE_EXISTS') return "Vous avez déjà ce centre d'intérêt.";
    if (error.code === 'TOO_MANY_PREFERENCES') return "10 centres d'intérêt au plus : supprimez-en un d'abord.";
    if (error.status === 400) return 'Le nom doit faire de 1 à 80 caractères.';
  }
  return boardErrorMessage(error);
}
