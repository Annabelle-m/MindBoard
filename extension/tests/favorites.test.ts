// @vitest-environment jsdom
// Page Mes Favoris (A-10, spec docs/specs/favoris.md CA-14). L'API est simulée.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';

const add = vi.hoisted(() => ({ requestAccess: vi.fn(), readAndSave: vi.fn() }));
vi.mock('../src/lib/add-article', async (original) => ({ ...await original<object>(), ...add }));
const board = vi.hoisted(() => ({ setCardCategory: vi.fn() }));
vi.mock('../src/lib/board', async (original) => ({ ...await original<object>(), ...board }));

const html = readFileSync(resolve(__dirname, '../static/favorites.html'), 'utf8');
const body = /<body[^>]*>([\s\S]*)<\/body>/.exec(html)![1].replace(/<script[\s\S]*?<\/script>/g, '');
const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } });
const item = (id: number) => ({ id, subscription_id: 1, source: 'Le blog', url: `https://exemple.fr/${id}`, title: `Titre ${id}`, kind: 'article', published_at: '2026-12-16T10:00:00Z', saved: false });
const answers: Record<string, unknown> = {
  '/me': { user: { id: 1, first_name: 'Ana', last_name: 'Martin', email: 'ana@exemple.fr', created_at: '…' } },
  '/subscriptions': { subscriptions: [{ id: 1, title: 'Le blog', feed_url: 'https://exemple.fr/feed', site_url: null, kind: 'rss', refreshed_at: null, created_at: '…' }] },
  '/feed': { items: [item(1), item(2)], due: 0 },
  '/categories': { categories: [{ id: 7, name: 'IA', color: '#e85800', card_count: 0, created_at: '…' }] },
};

const action = (id: number, selector: string) => document.querySelector<HTMLButtonElement>(`[data-id="${id}"] ${selector}`)!;
const settle = () => new Promise((r) => setTimeout(r, 0));

describe('CA-14 : la catégorie est choisie avant « Cours » ou « Résumé »', () => {
  beforeAll(async () => {
    document.body.innerHTML = body;
    // jsdom ne sait pas ouvrir un <dialog>
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
    installFakeChrome({ token: 'jeton-ana' });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => json(answers[new URL(url).pathname])));
    await import('../src/favorites/favorites');
    await vi.waitFor(() => expect(document.querySelectorAll('#feed [data-id]')).toHaveLength(2));
  });

  it('sans catégorie : « Cours » et « Résumé » désactivés, « Garder » utilisable', () => {
    expect([action(1, '.course').disabled, action(1, '.summary').disabled]).toEqual([true, true]);
    expect(action(1, '.course').title).toBe('Choisissez d\'abord une catégorie');
    expect(action(1, '[title="Garder dans le fil d\'attente"]').disabled).toBe(false);
  });

  it('catégorie choisie : les deux sont activés, pour cet élément seulement', () => {
    action(1, '.category-option').click();
    expect([action(1, '.course').disabled, action(1, '.summary').disabled, action(2, '.course').disabled]).toEqual([false, false, true]);
  });

  it('« Garder » enregistre dans la catégorie choisie, y compris pour une page déjà enregistrée', async () => {
    add.requestAccess.mockResolvedValue(item(1).url);
    add.readAndSave.mockResolvedValue({ status: 'exists', cardId: 42 });
    action(1, '[title="Garder dans le fil d\'attente"]').click();
    await settle();
    await settle();
    expect(add.readAndSave.mock.calls[0].slice(1)).toEqual(['article', 7]);
    expect(board.setCardCategory).toHaveBeenCalledWith(42, 7);
  });
});

describe('CA-13 : « Gérer mes sources » ouvre les abonnements dans une fenêtre, en tableau', () => {
  it('fenêtre ouverte au clic, une ligne par source avec « Se désabonner », puis fermée', () => {
    expect(document.querySelector('.modal')).toBeNull();
    (document.getElementById('show-sources') as HTMLButtonElement).click();
    const modal = document.querySelector('.modal')!;
    expect(modal.querySelector('h2')!.textContent).toBe('Mes sources');
    expect([...modal.querySelectorAll('th')].map((c) => c.textContent)).toEqual(['Source', 'Type', 'Dernière lecture', 'Actions']);
    expect([...modal.querySelectorAll('tbody td')].slice(0, 3).map((c) => c.textContent)).toEqual(['Le blog', 'Flux RSS ou Atom', 'Pas encore lu']);
    expect(modal.querySelector('[aria-label="Se désabonner de « Le blog »"]')).not.toBeNull();
    modal.querySelector<HTMLButtonElement>('.modal-close')!.click();
    expect(document.querySelector('.modal')).toBeNull();
  });
});
