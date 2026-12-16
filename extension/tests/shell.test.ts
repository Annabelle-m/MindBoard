// @vitest-environment jsdom
// Navigation commune et session (B-12). Spec : docs/specs/interface.md.
import { beforeEach, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { announceUserUpdated, mountShell } from '../src/lib/shell';

const ana = { id: 1, first_name: 'Ana', last_name: '<b>Martin</b>', email: 'ana@exemple.fr', created_at: '2026-12-15T09:00:00Z' };
let data: Record<string, unknown>;
const answer = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
const nav = () => document.getElementById('app-nav')!;
const status = () => document.getElementById('status')!.textContent;

beforeEach(() => {
  data = installFakeChrome({ token: 'jeton' });
  document.body.innerHTML = '<nav id="app-nav"></nav><p id="status"></p>';
});

it('CA-1, CA-11 : compte affiché en texte ; « Déconnexion » efface le jeton et prévient la page', async () => {
  answer(200, { user: ana });
  const onSession = vi.fn();
  await mountShell(onSession);
  expect(onSession).toHaveBeenLastCalledWith(ana);
  expect(nav().querySelector('.account strong')?.textContent).toBe('Ana <b>Martin</b>');
  nav().querySelector<HTMLButtonElement>('.logout')!.click();
  await vi.waitFor(() => expect(onSession).toHaveBeenLastCalledWith(null));
  expect(data).not.toHaveProperty('token');
  expect(nav().querySelector('.account')).toBeNull();
});

it('CA-2 : jeton refusé (401) → session terminée', async () => {
  answer(401, { error: { code: 'UNAUTHORIZED', message: 'Jeton expiré.' } });
  const onSession = vi.fn();
  await mountShell(onSession);
  await vi.waitFor(() => expect(onSession).toHaveBeenCalledWith(null));
});

it('CA-10 : panne du serveur → message, sans déconnecter', async () => {
  answer(500, { error: { code: 'INTERNAL_ERROR', message: 'Une erreur inattendue est survenue.' } });
  const onSession = vi.fn();
  await mountShell(onSession);
  expect(status()).toBe('Une erreur inattendue est survenue.');
  expect(onSession).not.toHaveBeenCalled();
  expect(data.token).toBe('jeton');
});

it('CA-1 : Paramètres est hors de la liste principale, juste au-dessus du compte', async () => {
  answer(200, { user: ana });
  await mountShell();
  const lists = nav().querySelectorAll('.nav-list');
  const hrefs = (root: Element) => [...root.querySelectorAll('a')].map((a) => a.getAttribute('href'));
  expect(hrefs(lists[0]!)).toEqual(['home.html', 'library.html', 'favorites.html', 'whiteboard.html']);
  const bottom = nav().querySelector('.nav-account')!;
  expect(hrefs(bottom)).toEqual(['options.html', 'profile.html']);
  // Dans le bloc du bas, le lien Paramètres précède directement le compte
  const settings = bottom.querySelector('a[href="options.html"]')!;
  const account = bottom.querySelector('.account')!;
  expect(settings.compareDocumentPosition(account) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(settings.closest('.nav-account')).toBe(account.closest('.nav-account'));
});

it('CA-1 : Paramètres reste visible sans session, sans compte affiché', async () => {
  answer(401, { error: { code: 'UNAUTHORIZED', message: 'Jeton expiré.' } });
  await mountShell();
  expect(nav().querySelector('.nav-account a[href="options.html"]')).not.toBeNull();
  expect(nav().querySelector('.account')).toBeNull();
});

it('CA-16 : le compte affiché suit une modification du profil', async () => {
  answer(200, { user: ana });
  await mountShell();
  announceUserUpdated({ ...ana, first_name: 'Anaïs' });
  expect(nav().querySelector('.account strong')?.textContent).toBe('Anaïs <b>Martin</b>');
});

it('admin CA-14 : le lien Administration n’apparaît que pour un admin', async () => {
  answer(200, { user: ana });
  await mountShell();
  expect(nav().querySelector('a[href="admin.html"]')).toBeNull();

  answer(200, { user: { ...ana, is_admin: true } });
  document.body.innerHTML = '<nav id="app-nav"></nav><p id="status"></p>';
  await mountShell();
  const lists = nav().querySelectorAll('.nav-list');
  expect([...lists[0]!.querySelectorAll('a')].map((a) => a.getAttribute('href')))
    .toEqual(['home.html', 'library.html', 'favorites.html', 'whiteboard.html', 'admin.html']);
});
