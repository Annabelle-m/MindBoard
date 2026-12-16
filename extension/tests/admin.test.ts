// @vitest-environment jsdom
// Page Administration : spec docs/specs/admin.md, CA-14 et CA-15.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { ApiError } from '../src/lib/api';
import { adminErrorMessage, removeBlockedDomain } from '../src/lib/admin';

const html = readFileSync(join(import.meta.dirname, '../static/admin.html'), 'utf8');
const ana = { id: 1, first_name: 'Ana', last_name: 'Martin', email: 'ana@exemple.fr', created_at: '2026-12-15T09:00:00Z' };
const chef = { ...ana, id: 9, first_name: 'Chef', email: 'chef@exemple.fr', is_admin: true };
const stats = { users: 2, admins: 1, cards: 5, summaries: 1, courses: 2, blocked_domains: 1 };
const users = [
  { ...ana, first_name: '<img src=x onerror=alert(1)>', is_admin: false, card_count: 5, generation_count: 3 },
  { ...chef, card_count: 0, generation_count: 0 },
];
let domains = [{ domain: 'linkedin.com', reason: 'Conditions' }];

const json = (status: number, body?: unknown) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
let fetchMock: ReturnType<typeof vi.fn>;
const calls = () => fetchMock.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${new URL(url).pathname}`);

/** Répond comme l'API, pour l'utilisateur donné. */
function serve(me: object) {
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const route = `${init?.method ?? 'GET'} ${new URL(url).pathname}`;
    if (route === 'GET /me') return json(200, { user: me });
    if (route === 'GET /admin/stats') return json(200, { stats });
    if (route === 'GET /admin/users') return json(200, { users });
    if (route === 'GET /admin/blocked-domains') return json(200, { blocked_domains: domains });
    if (route === 'DELETE /admin/users/1') return json(204);
    if (route === 'POST /admin/blocked-domains') {
      const body = JSON.parse(String(init!.body));
      domains = [...domains, { domain: 'exemple.fr', reason: body.reason }];
      return json(201, { blocked_domain: domains.at(-1) });
    }
    return json(404, { error: { code: 'NOT_FOUND', message: 'Introuvable.' } });
  });
  vi.stubGlobal('fetch', fetchMock);
}

async function openPage(me: object) {
  vi.resetModules();
  installFakeChrome({ token: 'jeton', apiUrl: 'https://mindboard-api-a8lr.onrender.com' });
  serve(me);
  document.documentElement.innerHTML = html.replace(/<script[^>]*><\/script>/, '');
  await import('../src/admin/admin');
}
const $ = (id: string) => document.getElementById(id)!;

beforeEach(() => {
  // jsdom ne sait pas ouvrir un <dialog>
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
  domains = [{ domain: 'linkedin.com', reason: 'Conditions' }];
});

describe('page Administration', () => {
  it('CA-14 : un non-admin voit « Accès réservé » et aucune donnée n’est demandée', async () => {
    await openPage(ana);
    await vi.waitFor(() => expect($('forbidden').hidden).toBe(false));
    expect($('content').hidden).toBe(true);
    expect(calls().filter((c) => c.includes('/admin/'))).toEqual([]);
  });

  it('CA-15 : statistiques, utilisateurs en texte, pas de bouton Supprimer sur un admin', async () => {
    await openPage(chef);
    await vi.waitFor(() => expect($('users').children).toHaveLength(2));
    expect($('content').hidden).toBe(false);
    expect($('stats').textContent).toContain('Articles5');
    const [first, second] = [...$('users').children] as HTMLElement[];
    expect(first!.querySelector('img')).toBeNull();
    expect(first!.textContent).toContain('<img src=x onerror=alert(1)> Martin');
    expect(first!.querySelector('button')?.textContent).toBe('Supprimer');
    expect(second!.querySelector('button')).toBeNull();
    expect(second!.textContent).toContain('Admin');
    expect($('domains').textContent).toContain('linkedin.com');
  });

  it('CA-15 : supprimer un utilisateur demande une confirmation', async () => {
    await openPage(chef);
    await vi.waitFor(() => expect($('users').children).toHaveLength(2));
    const row = () => $('users').querySelector<HTMLElement>('[data-user-id="1"]')!;
    row().querySelector('button')!.click();
    expect(calls()).not.toContain('DELETE /admin/users/1');
    const confirm = document.querySelector<HTMLButtonElement>('.confirm-dialog .danger-confirm')!;
    expect(confirm.textContent).toBe('Supprimer');
    confirm.click();
    await vi.waitFor(() => expect($('users-status').textContent).toContain('supprimé'));
    expect(calls()).toContain('DELETE /admin/users/1');
  });

  it('CA-15 : ajouter un domaine met la liste à jour', async () => {
    await openPage(chef);
    await vi.waitFor(() => expect($('domains').children).toHaveLength(1));
    (document.getElementById('domain-name') as HTMLInputElement).value = 'exemple.fr';
    (document.getElementById('domain-reason') as HTMLInputElement).value = 'Test';
    (document.getElementById('domain-form') as HTMLFormElement).requestSubmit();
    await vi.waitFor(() => expect($('domains').children).toHaveLength(2));
    expect($('domains-status').textContent).toBe('exemple.fr est maintenant interdit.');
  });
});

describe('module admin', () => {
  it('encode le domaine dans l’URL', async () => {
    installFakeChrome({ token: 'jeton', apiUrl: 'https://mindboard-api-a8lr.onrender.com' });
    serve(chef);
    await removeBlockedDomain('a/b.fr').catch(() => {});
    expect(fetchMock.mock.calls[0]![0]).toBe('https://mindboard-api-a8lr.onrender.com/admin/blocked-domains/a%2Fb.fr');
  });

  it.each([
    [new ApiError(403, 'FORBIDDEN', ''), 'Accès réservé aux administrateurs.'],
    [new ApiError(403, 'ADMIN_PROTECTED', ''), 'Un compte administrateur ne peut pas être supprimé.'],
    [new ApiError(409, 'DOMAIN_ALREADY_BLOCKED', ''), 'Ce domaine est déjà interdit.'],
    [new ApiError(400, 'VALIDATION_ERROR', '', [{ field: 'domain', issue: 'invalid_format' }]), 'Domaine invalide : saisissez un nom comme exemple.fr, sans https://.'],
  ])('message d’erreur pour %o', (error, message) => {
    expect(adminErrorMessage(error)).toBe(message);
  });
});
