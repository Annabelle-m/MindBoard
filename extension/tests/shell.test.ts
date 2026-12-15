// @vitest-environment jsdom
// Navigation commune et session (B-12). Spec : docs/specs/interface.md.
import { beforeEach, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { mountShell } from '../src/lib/shell';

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
