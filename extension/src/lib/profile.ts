// Modifier ses informations, changer son mot de passe, supprimer son compte
// (routes PATCH /me et DELETE /me de docs/api.md, spec docs/specs/interface.md CA-16 à CA-19).
import { api, ApiError } from './api';
import { authErrorMessage, type User } from './auth';
import { forgetAllImages } from './card-images';
import { clearAccountData, clearToken } from './storage';

export interface ProfileChanges {
  first_name?: string;
  last_name?: string;
  email?: string;
  /** Exigé par l'API dès qu'on change l'email. */
  current_password?: string;
}

/** N'envoie que les champs donnés : l'API laisse les autres inchangés. */
export async function updateProfile(changes: ProfileChanges): Promise<User> {
  return (await api<{ user: User }>('/me', { method: 'PATCH', body: changes })).user;
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<User> {
  return (await api<{ user: User }>('/me', {
    method: 'PATCH',
    body: { current_password: currentPassword, new_password: newPassword },
  })).user;
}

/**
 * Supprime le compte et toutes ses données côté serveur, puis oublie le compte ici. Si l'API refuse
 * (mot de passe faux, serveur injoignable), rien n'est effacé. Le jeton part en dernier : les pages
 * ouvertes réagissent à sa disparition.
 */
export async function deleteAccount(userId: number, password: string): Promise<void> {
  await api('/me', { method: 'DELETE', body: { password } });
  await clearAccountData(userId);
  await forgetAllImages();
  await clearToken();
}

/** Message affiché sous les formulaires du profil (CA-17). */
export function profileErrorMessage(error: unknown): string {
  // 403 et non 401 : l'API ne déconnecte pas l'utilisateur pour un mot de passe faux
  if (error instanceof ApiError && error.status === 403) return 'Mot de passe actuel incorrect';
  return authErrorMessage(error);
}
