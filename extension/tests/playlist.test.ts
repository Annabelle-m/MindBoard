// @vitest-environment jsdom
// Playlist du whiteboard (spec docs/specs/whiteboard.md CA-15 à CA-20).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import type { Card } from '../src/lib/board';
import { boardOrder, choosePlaylist, openPlaylist } from '../src/lib/playlist';

const card = (id: number, extra: Partial<Card> = {}) =>
  ({ id, pos_x: 0, pos_y: 0, url: `https://exemple.fr/${id}`, title: `Titre ${id}`, kind: 'article', ...extra }) as Card;
const video = (id: number) => card(id, { kind: 'video', url: `https://www.youtube.com/watch?v=abcdef${id}` });
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const press = (label: string) => document.querySelector<HTMLButtonElement>(`.modal [aria-label="${label}"]`)!.click();
const titles = () => [...document.querySelectorAll('.playlist-title')].map((e) => e.textContent);
const stage = () => document.querySelector('.playlist-stage')!;
const frame = () => stage().querySelector('iframe')?.getAttribute('src') ?? null;

let granted: boolean;
let rules: unknown[];
let posted: unknown[];
let generations: { id: number; kind: string }[];
const section = { position: 1, title: 'Idées', content: 'Du **gras** <img src=x onerror=alert(1)>' };

beforeEach(() => {
  installFakeChrome({ token: 'jeton' });
  granted = true;
  rules = [];
  posted = [];
  generations = [];
  document.body.innerHTML = '';
  localStorage.clear();
  Object.assign(chrome, {
    permissions: { request: vi.fn(async () => granted), contains: vi.fn(async () => false) },
    tabs: { getCurrent: async () => ({ id: 9 }) },
    declarativeNetRequest: { updateSessionRules: async (change: unknown) => { rules.push(change); } },
  });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '');
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (init?.method === 'POST') { posted.push(JSON.parse(String(init.body))); return json({ generation: { id: 5 } }); }
    if (path.startsWith('/generations?')) return json({ generations });
    return json({ generation: { id: 5, kind: 'summary', sources: [{ card_id: 1 }], sections: [section] } });
  }));
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
});

describe('playlist', () => {
  it('CA-15 : ordre du tableau, colonne par colonne, de haut en bas', () => {
    const at = (id: number, pos_x: number, pos_y: number) => card(id, { pos_x, pos_y });
    expect(boardOrder([at(1, 264, 0), at(2, 0, 240), at(3, 0, 0)]).map((c) => c.id)).toEqual([3, 2, 1]);
  });

  it('CA-15 : flèches, liste réordonnée, croix', async () => {
    openPlaylist([video(1), video(2), video(3)]);
    press('Monter « Titre 3 »');
    press('Descendre « Titre 1 »');
    expect(titles()).toEqual(['Titre 3', 'Titre 1', 'Titre 2']);
    // L'élément affiché reste le même pendant le classement : Titre 1, désormais deuxième
    press('Suivant');
    await settle();
    expect(document.querySelector('[aria-current="true"] .playlist-title')!.textContent).toBe('Titre 2');
    expect(frame()).toContain('/embed/abcdef2');
    press('Précédent');
    await settle();
    expect(frame()).toContain('/embed/abcdef1');
    press('Fermer');
    expect(document.querySelector('.modal')).toBeNull();
  });

  it('CA-16 : vidéos seules par défaut, la case ajoute le reste ; sélection : tout', async () => {
    openPlaylist([card(1), video(2)]);
    expect(titles()).toEqual(['Titre 2']);
    document.querySelector<HTMLInputElement>('.playlist-all input')!.click();
    expect(titles()).toEqual(['Titre 2', 'Titre 1']);
    press('Suivant');
    await settle();
    // Un article : son site, après accord ; jamais le texte brut
    expect(frame()).toBeNull();
    press('Afficher le site');
    await settle();
    expect(frame()).toBe('https://exemple.fr/1');
    expect(stage().querySelector('iframe')!.getAttribute('sandbox')).not.toContain('allow-top-navigation');
    expect(chrome.permissions.request).toHaveBeenLastCalledWith({ origins: ['https://exemple.fr/*'] });
    press('Fermer');
    openPlaylist([card(1), video(2)], { all: true });
    expect(titles()).toEqual(['Titre 1', 'Titre 2']);
  });

  it('CA-16 : une adresse qui n’est pas du web est écartée', () => {
    openPlaylist([card(1), card(2, { url: 'javascript:alert(1)' })]);
    expect(titles()).toEqual(['Titre 1']);
  });

  it('CA-17 : résumé généré pour la carte seule, Markdown assaini ; existant réaffiché sans nouvel appel', async () => {
    openPlaylist([card(1)]);
    press('Résumé');
    await settle();
    // Comme sur l'accueil : la pastille « Résumé », puis la fenêtre du niveau
    stage().querySelector<HTMLButtonElement>('button.soft.summary')!.click();
    expect(posted).toEqual([]);
    document.querySelector<HTMLButtonElement>('.level-dialog [value=expert]')!.click();
    await settle();
    expect(posted).toEqual([{ kind: 'summary', level: 'expert', length: 'short', card_ids: [1] }]);
    expect(stage().querySelector('.markdown strong')!.textContent).toBe('gras');
    expect(stage().querySelector('[onerror]')).toBeNull();
    generations = [{ id: 5, kind: 'summary' }];
    press('Original');
    press('Résumé');
    await settle();
    expect([posted.length, stage().querySelector('.markdown strong')?.textContent]).toEqual([1, 'gras']);
  });

  it('CA-17 : pendant la génération, changer de carte et revenir montre l’attente, sans second envoi', async () => {
    let answer = () => {};
    const reply = fetch;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') await new Promise<void>((resolve) => { answer = resolve; });
      return reply(url, init);
    }));
    openPlaylist([card(1), card(2)]);
    press('Cours');
    await settle();
    stage().querySelector<HTMLButtonElement>('button.soft.course')!.click();
    document.querySelector<HTMLButtonElement>('.level-dialog [value=beginner]')!.click();
    await settle();
    press('Suivant');
    await settle();
    expect(stage().querySelector('.spinner')).toBeNull();
    press('Précédent');
    await settle();
    expect(stage().textContent).toContain('Traitement en cours…');
    expect(stage().querySelector<HTMLButtonElement>('button.soft')!.disabled).toBe(true);
    answer();
    await settle();
    expect([posted.length, stage().querySelector('.markdown strong')?.textContent]).toEqual([1, 'gras']);
  });

  it('CA-15 : flèche grisée au premier et au dernier élément', () => {
    openPlaylist([card(1), card(2), card(3)]);
    const off = () => [...document.querySelectorAll<HTMLButtonElement>('.playlist-arrow')].map((b) => b.disabled);
    expect(off()).toEqual([true, false]);
    press('Suivant');
    expect(off()).toEqual([false, false]);
    press('Suivant');
    expect(off()).toEqual([false, true]);
  });

  it('CA-20 : fin de vidéo → suite si la lecture automatique est cochée ; messages étrangers ignorés', async () => {
    const says = (info: unknown, origin = 'https://www.youtube.com') => {
      const source = stage().querySelector('iframe')!.contentWindow;
      window.dispatchEvent(new MessageEvent('message', { source, origin, data: JSON.stringify({ event: 'infoDelivery', info }) }));
    };
    const auto = () => document.querySelector<HTMLInputElement>('.playlist-auto input')!;
    const playing = () => document.querySelector('[aria-current="true"] .playlist-title')!.textContent;
    openPlaylist([video(1), video(2), card(3)], { all: true });
    await settle();
    says({ playerState: 1 });
    says({ playerState: 0 }, 'https://exemple.fr');
    expect(playing()).toBe('Titre 1');
    says({ playerState: 0 });
    await settle();
    expect(playing()).toBe('Titre 2');
    auto().click();
    says({ playerState: 0 });
    expect(playing()).toBe('Titre 2');
    press('Fermer');
    // Le choix est retenu ; sans vidéo, la case n'a pas lieu d'être
    openPlaylist([video(1)]);
    expect(auto().checked).toBe(false);
    press('Fermer');
    openPlaylist([card(1)]);
    expect(document.querySelector<HTMLElement>('.playlist-auto')!.hidden).toBe(true);
  });

  it('CA-18 : accès au lecteur demandé une fois, origine jointe pour cet onglet, retirée à la fermeture', async () => {
    openPlaylist([video(1), video(2)]);
    await settle();
    press('Suivant');
    await settle();
    expect(chrome.permissions.request).toHaveBeenCalledTimes(1);
    expect(rules[0]).toMatchObject({ addRules: [{ condition: { tabIds: [9] } }] });
    press('Fermer');
    await settle();
    expect(rules.at(-1)).toEqual({ removeRuleIds: [1, 2] });
  });

  it('CA-18 : accès refusé → pas de lecteur, lien vers la vidéo', async () => {
    granted = false;
    openPlaylist([video(1)]);
    await settle();
    expect(frame()).toBeNull();
    expect(stage().querySelector('a')!.getAttribute('href')).toBe('https://www.youtube.com/watch?v=abcdef1');
  });

  it('CA-19 : enregistrée avec son ordre, rouverte, supprimée', async () => {
    const cards = [card(1), card(2), card(3)];
    openPlaylist(cards, { all: true });
    press('Monter « Titre 3 »');
    const name = document.querySelector<HTMLInputElement>('.playlist-save input')!;
    name.value = 'Veille';
    document.querySelector<HTMLButtonElement>('.playlist-save button')!.click();
    await settle();
    press('Fermer');
    openPlaylist([card(2)], { library: cards });
    await settle();
    const saved = document.querySelector<HTMLSelectElement>('.playlist-saved')!;
    saved.value = 'Veille';
    saved.dispatchEvent(new Event('change'));
    await settle();
    expect(titles()).toEqual(['Titre 1', 'Titre 3', 'Titre 2']);
    press('Supprimer cette playlist');
    await settle();
    expect(saved.hidden).toBe(true);
  });

  it('CA-15 : « Mes playlists » propose les listes enregistrées, les ouvre et les supprime', async () => {
    await chrome.storage.local.set({ playlists: [{ name: 'Veille', cardIds: [2, 1] }, { name: 'Autre compte', cardIds: [99] }] });
    await choosePlaylist([card(1), card(2)]);
    expect([...document.querySelectorAll('.playlist-choice .playlist-title')].map((e) => e.textContent)).toEqual(['Veille']);
    press('Lire la playlist « Veille »');
    await settle();
    expect(titles()).toEqual(['Titre 2', 'Titre 1']);
    press('Fermer');
    await choosePlaylist([card(1), card(2)]);
    press('Supprimer la playlist « Veille »');
    await settle();
    expect(document.querySelectorAll('.playlist-choice')).toHaveLength(0);
  });
});
