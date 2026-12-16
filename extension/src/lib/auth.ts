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
  /** Le compte a un code de récupération (mot de passe oublié). Absent avec une API antérieure à A-11. */
  has_recovery_code?: boolean;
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

/**
 * Crée le compte et renvoie son code de récupération, à montrer une seule fois (auth CA-33).
 * La connexion vient ensuite, quand l'utilisateur a noté son code.
 */
export async function register(fields: RegisterFields): Promise<string> {
  return (await api<{ recovery_code: string }>('/auth/register', { method: 'POST', body: fields, auth: false })).recovery_code;
}

/** Mot de passe oublié (auth CA-32) : renvoie le nouveau code, l'ancien ne vaut plus rien. Ne connecte pas. */
export async function resetPassword(email: string, recoveryCode: string, newPassword: string): Promise<string> {
  return (await api<{ recovery_code: string }>('/auth/reset-password', {
    method: 'POST',
    body: { email, recovery_code: recoveryCode, new_password: newPassword },
    auth: false,
  })).recovery_code;
}

/** Nouveau code depuis le profil (auth CA-34) : le mot de passe est redemandé. */
export async function renewRecoveryCode(password: string): Promise<string> {
  return (await api<{ recovery_code: string }>('/me/recovery-code', { method: 'POST', body: { password } })).recovery_code;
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
  recovery_code: 'code de récupération',
};

/** Message affiché sous les formulaires (CA-11). */
export function authErrorMessage(error: unknown): string {
  if (error instanceof NetworkError) return error.message;
  if (!(error instanceof ApiError)) return 'Erreur inattendue, réessayez.';
  if (error.status === 401 && error.code === 'INVALID_RECOVERY_CODE') return 'Email ou code de récupération incorrect';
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
