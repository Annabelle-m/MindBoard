// Ajout d'un article par son adresse (B-12, CA-12). Spec : docs/specs/interface.md.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { addErrorMessage, addFromUrl, normalizeArticleUrl } from '../src/lib/add-article';

const page = { url: 'https://exemple.fr/a', title: 'Titre', kind: 'article', content: 'Texte' };
let calls: string[];
let tab: { id: number; status: string; url?: string };
let granted: boolean;
let extracted: unknown;

beforeEach(() => {
  installFakeChrome({ token: 'jeton' });
  calls = [];
  tab = { id: 5, status: 'complete', url: page.url };
  granted = true;
  extracted = { ok: true, page };
  Object.assign(chrome, {
    permissions: {
      request: async ({ origins }: { origins: string[] }) => { calls.push(`demande ${origins}`); return granted; },
      remove: async ({ origins }: { origins: string[] }) => { calls.push(`rend ${origins}`); return true; },
    },
    tabs: {
      create: async ({ url, active }: { url: string; active: boolean }) => { calls.push(`ouvre ${url} ${active}`); return tab; },
      get: async () => tab,
      remove: async (id: number) => { calls.push(`ferme ${id}`); },
    },
    scripting: { executeScript: async (options: { func?: unknown }) => [{ result: options.func ? extracted : undefined }] },
  });
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ card: { id: 42 } }), { status: 201 })));
});

describe('normalizeArticleUrl', () => {
  it.each([[' exemple.fr/a ', 'https://exemple.fr/a'], ['http://exemple.fr/a', 'http://exemple.fr/a']])('%s → %s', (input, expected) => {
    expect(normalizeArticleUrl(input)).toBe(expected);
  });
  it.each(['', 'deux mots', 'javascript:alert(1)', 'file:///etc/passwd', 'https://exemple.fr/doc.pdf'])('refuse « %s »', (input) => {
    expect(() => normalizeArticleUrl(input)).toThrow();
  });
});

it('CA-12 : accès demandé au seul site, page lue en arrière-plan, onglet fermé, accès rendu', async () => {
  expect(await addFromUrl('exemple.fr/a')).toEqual({ status: 'saved', cardId: 42 });
  expect(calls).toEqual(['demande https://exemple.fr/*', 'ouvre https://exemple.fr/a false', 'ferme 5', 'rend https://exemple.fr/*']);
});

it('CA-12 : accès refusé → aucun onglet ouvert, rien d’enregistré', async () => {
  granted = false;
  const error = await addFromUrl('https://exemple.fr/a').catch((e) => e);
  expect(addErrorMessage(error)).toMatch(/Accès au site refusé/);
  expect(calls).toEqual(['demande https://exemple.fr/*']);
  expect(fetch).not.toHaveBeenCalled();
});

it('CA-12 : page illisible → message, onglet fermé et accès rendu quand même', async () => {
  extracted = { ok: false };
  const error = await addFromUrl('https://exemple.fr/a').catch((e) => e);
  expect(addErrorMessage(error)).toMatch(/icône MindBoard/);
  expect(calls.slice(-2)).toEqual(['ferme 5', 'rend https://exemple.fr/*']);
  expect(fetch).not.toHaveBeenCalled();
});

it('CA-12 : l’accès à l’API n’est jamais rendu', async () => {
  tab.url = 'https://mindboard-api-a8lr.onrender.com/a';
  await addFromUrl('https://mindboard-api-a8lr.onrender.com/a');
  expect(calls.filter((call) => call.startsWith('rend'))).toEqual([]);
});
