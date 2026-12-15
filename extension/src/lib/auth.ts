// Connexion, inscription et déconnexion (spec docs/specs/auth.md, routes /auth/* de docs/api.md).
import { api, ApiError, NetworkError } from './api';
import { clearToken, setToken } from './storage';

export interface User {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  created_at: string;
  /** Absent avec une API antérieure à l'espace admin : traité comme false. */
  is_admin?: boolean;
}

export interface RegisterFields {
  first_name: string;
  last_name: string;
  email: string;
  password: string;
}

export async function login(email: string, password: string): Promise<User> {
  const res = await api<{ token: string; expires_at: string; user: User }>('/auth/login', {
    method: 'POST',
    body: { email, password },
    auth: false,
  });
  await setToken(res.token);
  return res.user;
}

/** Crée le compte puis connecte l'utilisateur avec les mêmes identifiants. */
export async function register(fields: RegisterFields): Promise<User> {
  await api('/auth/register', { method: 'POST', body: fields, auth: false });
  return login(fields.email, fields.password);
}

/** Pas de table de sessions (D-03) : se déconnecter, c'est oublier le jeton. */
export async function logout(): Promise<void> {
  await clearToken();
}

const FIELD_LABELS: Record<string, string> = {
  first_name: 'prénom',
  last_name: 'nom',
  email: 'email',
  password: 'mot de passe',
  new_password: 'nouveau mot de passe',
  current_password: 'mot de passe actuel',
};

/** Message affiché sous les formulaires (CA-11). */
export function authErrorMessage(error: unknown): string {
  if (error instanceof NetworkError) return error.message;
  if (!(error instanceof ApiError)) return 'Erreur inattendue, réessayez.';
  if (error.status === 401) return 'Email ou mot de passe incorrect';
  if (error.status === 409) return 'Un compte existe déjà avec cet email';
  if (error.status === 400 && Array.isArray(error.details)) {
    const fields = error.details
      .map((d) => (typeof d?.field === 'string' ? (FIELD_LABELS[d.field] ?? d.field) : null))
      .filter((f): f is string => f !== null);
    if (fields.length > 0) return `Champs à corriger : ${[...new Set(fields)].join(', ')}`;
  }
  return error.message;
}
