// @vitest-environment jsdom
// Écrans de connexion : mot de passe oublié et code de récupération (A-11, spec docs/specs/auth.md CA-32 et CA-33).
// Le balisage est celui de static/login.html ; le popup reprend les mêmes identifiants.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { mountAuthForms } from '../src/lib/auth-forms';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const html = readFileSync(resolve(__dirname, '../static/login.html'), 'utf8');
const body = /<body[^>]*>([\s\S]*)<\/body>/.exec(html)![1].replace(/<script[\s\S]*?<\/script>/g, '');
const user = { id: 1, first_name: 'Ana', last_name: 'Martin', email: 'ana@exemple.fr', created_at: '…' };

const $ = (id: string) => document.getElementById(id)!;
const fill = (values: Record<string, string>) =>
  Object.entries(values).forEach(([id, v]) => { ($(id) as HTMLInputElement).value = v; });
const submit = (id: string) => ($(id) as HTMLFormElement).requestSubmit();
const settle = () => new Promise((r) => setTimeout(r, 0));
const visible = () => ['login-form', 'register-form', 'forgot-form', 'recovery-panel'].filter((id) => !$(id).hidden);

let store: Record<string, unknown>;
let fetchMock: ReturnType<typeof vi.fn>;
let status: string[];
let onUser: ReturnType<typeof vi.fn<(u: typeof user) => void>>;

beforeEach(() => {
  document.body.innerHTML = body;
  store = installFakeChrome();
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  status = [];
  onUser = vi.fn<(u: typeof user) => void>();
  mountAuthForms((m = '') => status.push(m), onUser);
});

describe('CA-32 : mot de passe oublié', () => {
  it('le lien ouvre le formulaire, le retour ramène à la connexion', () => {
    expect(visible()).toEqual(['login-form']);
    $('show-forgot').click();
    expect(visible()).toEqual(['forgot-form']);
    $('forgot-back').click();
    expect(visible()).toEqual(['login-form']);
  });

  it('succès → nouveau code affiché, puis connexion avec le nouveau mot de passe une fois le code noté', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, { recovery_code: 'NEW0-NEW1-NEW2-NEW3' }))
      .mockResolvedValueOnce(json(200, { token: 'jeton-ana', expires_at: '…', user }));
    $('show-forgot').click();
    fill({ 'forgot-email': 'ana@exemple.fr', 'forgot-code': 'k7qf-2m9x-hd4r-8wzn', 'forgot-password': 'nouveau-secret' });
    submit('forgot-form');
    await settle();

    expect(visible()).toEqual(['recovery-panel']);
    expect($('recovery-panel').querySelector('.recovery-code')?.textContent).toBe('NEW0-NEW1-NEW2-NEW3');
    expect('token' in store).toBe(false);
    expect(($('forgot-password') as HTMLInputElement).value).toBe(''); // formulaire vidé

    $('recovery-panel').querySelector<HTMLButtonElement>('button.primary')!.click();
    await settle();
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ email: 'ana@exemple.fr', password: 'nouveau-secret' });
    expect(store.token).toBe('jeton-ana');
    expect(onUser).toHaveBeenCalledWith(user);
  });

  it('CA-35 : code refusé → message, le formulaire reste affiché', async () => {
    fetchMock.mockResolvedValue(json(401, { error: { code: 'INVALID_RECOVERY_CODE', message: '…' } }));
    $('show-forgot').click();
    fill({ 'forgot-email': 'ana@exemple.fr', 'forgot-code': 'AAAA-AAAA-AAAA-AAAA', 'forgot-password': 'nouveau-secret' });
    submit('forgot-form');
    await settle();
    expect(visible()).toEqual(['forgot-form']);
    expect(status.at(-1)).toBe('Email ou code de récupération incorrect');
  });
});

describe('CA-33 : code de récupération après l’inscription', () => {
  it('le code s’affiche en texte, la connexion n’a lieu qu’après confirmation', async () => {
    fetchMock
      .mockResolvedValueOnce(json(201, { user, recovery_code: '<b>K7QF</b>-2M9X' }))
      .mockResolvedValueOnce(json(200, { token: 'jeton-ana', expires_at: '…', user }));
    $('show-register').click();
    fill({ 'register-first-name': 'Ana', 'register-last-name': 'Martin', 'register-email': 'ana@exemple.fr', 'register-password': 'au-moins-8' });
    submit('register-form');
    await settle();

    expect(visible()).toEqual(['recovery-panel']);
    const code = $('recovery-panel').querySelector('.recovery-code')!;
    expect(code.textContent).toBe('<b>K7QF</b>-2M9X'); // jamais interprété comme du HTML
    expect(code.querySelector('b')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect('token' in store).toBe(false);

    $('recovery-panel').querySelector<HTMLButtonElement>('button.primary')!.click();
    await settle();
    expect(store.token).toBe('jeton-ana');
    expect(onUser).toHaveBeenCalledWith(user);
  });
});
