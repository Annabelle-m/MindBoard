// Tests de la vue d'une génération (B-09, CA-16) et de la génération multi-cartes (B-10, CA-15, CA-17).
// Spec : docs/specs/generation.md.
import { JSDOM } from 'jsdom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { ApiError, NetworkError } from '../src/lib/api';
import {
  formatDate, generateFromCards, generationKindLabel, generationsErrorMessage, getGeneration, listGenerations, MAX_SOURCES,
  toggleSelection,
} from '../src/lib/generations';
import { renderMarkdown } from '../src/lib/markdown';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  installFakeChrome({ token: 'jeton' });
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

const { window } = new JSDOM('<!doctype html><body></body>', { url: 'chrome-extension://abc/generation.html' });
const win = window as unknown as Window;
/** Rend le Markdown dans un conteneur et renvoie le conteneur, pour l'inspecter. */
const render = (markdown: string) => {
  const box = window.document.createElement('div');
  box.append(renderMarkdown(markdown, win));
  return box;
};

describe('renderMarkdown (CA-16 : Markdown assaini par DOMPurify)', () => {
  it('rend le Markdown courant : gras, listes, code, titres, tableau', () => {
    const box = render('Un index **B-tree**.\n\n- partiel\n- composite\n\n`CREATE INDEX`\n\n### Détail\n\n| a | b |\n| - | - |\n| 1 | 2 |');
    expect(box.querySelector('strong')?.textContent).toBe('B-tree');
    expect([...box.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['partiel', 'composite']);
    expect(box.querySelector('code')?.textContent).toBe('CREATE INDEX');
    expect(box.querySelector('h3')?.textContent).toBe('Détail');
    expect([...box.querySelectorAll('td')].map((td) => td.textContent)).toEqual(['1', '2']);
  });

  it('retire les scripts, les gestionnaires d\'événements et les balises hors Markdown', () => {
    const box = render('Texte <script>alert(1)</script><b onclick="alert(2)">gras</b><iframe src="https://x"></iframe><style>*{}</style>');
    expect(box.querySelector('script, iframe, style')).toBeNull();
    expect(box.innerHTML).not.toMatch(/onclick|alert/);
    expect(box.textContent).toContain('Texte');
  });

  it('retire les images (une image chargerait une adresse choisie par le LLM), y compris en Markdown', () => {
    const box = render('![pixel](https://traceur.exemple/p.gif) <img src="x" onerror="alert(1)">');
    expect(box.querySelector('img')).toBeNull();
    expect(box.innerHTML).not.toMatch(/onerror|traceur/);
  });

  it('liens http(s) conservés, ouverts dans un nouvel onglet sans accès à la page', () => {
    const a = render('[doc](https://www.postgresql.org/docs/)').querySelector('a')!;
    expect(a.getAttribute('href')).toBe('https://www.postgresql.org/docs/');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('liens javascript:, data: ou vers une page de l\'extension : href retiré, texte gardé', () => {
    const box = render('[a](javascript:alert(1)) [b](data:text/html,x) [c](chrome-extension://abc/options.html) <a href="JaVaScRiPt:alert(1)">d</a>');
    const links = [...box.querySelectorAll('a')];
    expect(links.map((l) => l.textContent)).toEqual(['a', 'b', 'c', 'd']);
    expect(links.every((l) => !l.hasAttribute('href'))).toBe(true);
  });
});

describe('API des générations', () => {
  it('getGeneration : GET /generations/:id', async () => {
    const generation = { id: 7, kind: 'course', title: 'T', provider: 'gemini', model: 'm', created_at: '2026-12-15T11:00:00Z', sources: [], sections: [] };
    fetchMock.mockResolvedValueOnce(json(200, { generation }));
    expect(await getGeneration(7)).toEqual(generation);
    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:3000/generations/7');
  });

  it('listGenerations : filtrée par carte, ordre de l\'API conservé (plus récentes d\'abord)', async () => {
    const generations = [{ id: 9, kind: 'course' }, { id: 4, kind: 'summary' }];
    fetchMock.mockResolvedValueOnce(json(200, { generations }));
    expect((await listGenerations(42)).map((g) => g.id)).toEqual([9, 4]);
    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:3000/generations?card_id=42');
  });
});

describe('Libellés', () => {
  it('type de génération', () => {
    expect(generationKindLabel('summary')).toBe('Résumé');
    expect(generationKindLabel('course')).toBe('Cours');
  });

  it('date en français ; date illisible → chaîne vide', () => {
    expect(formatDate('2026-12-15T11:00:00Z')).toMatch(/2026/);
    expect(formatDate('pas une date')).toBe('');
  });
});

describe('Génération multi-cartes depuis le whiteboard (B-10)', () => {
  it('CA-17 : l\'ordre de sélection devient l\'ordre des sources envoyé à l\'API', async () => {
    fetchMock.mockResolvedValueOnce(json(201, { generation: { id: 12 } }));
    expect(await generateFromCards('course', [8, 42, 17])).toBe(12);
    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:3000/generations');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ kind: 'course', card_ids: [8, 42, 17] });
  });

  it('CA-17 : chaque carte ajoutée va à la fin de la sélection', () => {
    let selection: number[] = [];
    for (const id of [8, 42, 17]) selection = toggleSelection(selection, id).selection;
    expect(selection).toEqual([8, 42, 17]);
  });

  it('retirer une carte fait remonter les suivantes ; la réajouter la remet à la fin', () => {
    const removed = toggleSelection([8, 42, 17], 42);
    expect(removed).toEqual({ selection: [8, 17], full: false });
    expect(toggleSelection(removed.selection, 42).selection).toEqual([8, 17, 42]);
  });

  it(`au plus ${MAX_SOURCES} cartes (limite de POST /generations) : la onzième est refusée`, () => {
    const ten = Array.from({ length: MAX_SOURCES }, (_, i) => i + 1);
    expect(toggleSelection(ten, 99)).toEqual({ selection: ten, full: true });
    expect(toggleSelection(ten, 3)).toEqual({ selection: ten.filter((x) => x !== 3), full: false });
  });

  it('CA-15 : 503 → message dédié ; 404 → une carte a disparu', () => {
    expect(generationsErrorMessage(new ApiError(503, 'LLM_UNAVAILABLE', '…'))).toBe("Les services d'IA sont indisponibles, réessayez plus tard");
    expect(generationsErrorMessage(new ApiError(404, 'NOT_FOUND', '…'))).toBe("Une des cartes n'existe plus. Rechargez le whiteboard.");
    expect(generationsErrorMessage(new NetworkError())).toBe('Serveur injoignable, vérifiez qu\'il est démarré puis réessayez');
  });
});
