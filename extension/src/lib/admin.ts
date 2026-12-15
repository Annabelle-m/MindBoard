// Espace admin (spec docs/specs/admin.md, routes /admin/* de docs/api.md).
import { api, ApiError } from './api';
import { authErrorMessage } from './auth';

export interface AdminStats {
  users: number;
  admins: number;
  cards: number;
  summaries: number;
  courses: number;
  blocked_domains: number;
}

export interface AdminUser {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  created_at: string;
  is_admin: boolean;
  card_count: number;
  generation_count: number;
}

export interface BlockedDomain {
  domain: string;
  reason: string;
}

export const getStats = async () => (await api<{ stats: AdminStats }>('/admin/stats')).stats;
export const listUsers = async () => (await api<{ users: AdminUser[] }>('/admin/users')).users;
export const deleteUser = (id: number) => api(`/admin/users/${id}`, { method: 'DELETE' });
export const listBlockedDomains = async () =>
  (await api<{ blocked_domains: BlockedDomain[] }>('/admin/blocked-domains')).blocked_domains;
export const addBlockedDomain = async (domain: string, reason: string) =>
  (await api<{ blocked_domain: BlockedDomain }>('/admin/blocked-domains', { method: 'POST', body: { domain, reason } })).blocked_domain;
export const removeBlockedDomain = (domain: string) =>
  api(`/admin/blocked-domains/${encodeURIComponent(domain)}`, { method: 'DELETE' });

/** Message affiché sur la page admin. */
export function adminErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Session expirée : reconnectez-vous depuis le popup.';
    if (error.code === 'FORBIDDEN') return 'Accès réservé aux administrateurs.';
    if (error.code === 'ADMIN_PROTECTED') return 'Un compte administrateur ne peut pas être supprimé.';
    if (error.code === 'DOMAIN_ALREADY_BLOCKED') return 'Ce domaine est déjà interdit.';
    if (error.status === 404) return 'Élément introuvable : il a peut-être déjà été supprimé.';
    if (error.status === 400) {
      const fields = Array.isArray(error.details) ? error.details.map((d: { field?: string }) => d.field) : [];
      if (fields.includes('domain')) return 'Domaine invalide : saisissez un nom comme exemple.fr, sans https://.';
      if (fields.includes('reason')) return 'La raison est obligatoire (300 caractères au plus).';
    }
  }
  return authErrorMessage(error);
}
