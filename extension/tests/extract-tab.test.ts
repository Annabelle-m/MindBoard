// Tests de l'injection à la demande (B-03) avec un faux chrome.scripting.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { extractTab, withTranscript } from '../src/lib/extract-tab';
import { UnsupportedPageError } from '../src/lib/extract';

const page = { url: 'https://exemple.fr/a', title: 'A', kind: 'article', content: 'Texte.' };
let executeScript: ReturnType<typeof vi.fn>;

beforeEach(() => {
  executeScript = vi.fn();
  (globalThis as any).chrome = { scripting: { executeScript } };
});

describe('extractTab', () => {
  it('injecte le script d\'extraction dans l\'onglet, puis appelle la fonction exposée', async () => {
    executeScript.mockResolvedValueOnce([{}]).mockResolvedValueOnce([{ result: { ok: true, page } }]);
    expect(await extractTab({ id: 7, url: 'https://exemple.fr/a' })).toEqual(page);
    expect(executeScript.mock.calls[0][0]).toEqual({ target: { tabId: 7 }, files: ['extract-page.js'] });
    expect(executeScript.mock.calls[1][0].target).toEqual({ tabId: 7 });
    expect(typeof executeScript.mock.calls[1][0].func).toBe('function');
  });

  it.each(['chrome://extensions/', 'about:blank', 'https://exemple.fr/doc.pdf'])(
    'CA-7 : %s → page non prise en charge, sans aucune injection',
    async (url) => {
      await expect(extractTab({ id: 7, url })).rejects.toBeInstanceOf(UnsupportedPageError);
      expect(executeScript).not.toHaveBeenCalled();
    },
  );

  it('CA-7 : onglet sans URL lisible → page non prise en charge', async () => {
    await expect(extractTab({ id: 7 })).rejects.toBeInstanceOf(UnsupportedPageError);
    expect(executeScript).not.toHaveBeenCalled();
  });

  it('injection refusée par le navigateur → page non prise en charge', async () => {
    executeScript.mockRejectedValue(new Error('Cannot access contents of the page'));
    await expect(extractTab({ id: 7, url: 'https://exemple.fr/a' })).rejects.toBeInstanceOf(UnsupportedPageError);
  });

  it('page sans texte (résultat ok: false) → page non prise en charge', async () => {
    executeScript.mockResolvedValueOnce([{}]).mockResolvedValueOnce([{ result: { ok: false } }]);
    await expect(extractTab({ id: 7, url: 'https://exemple.fr/a' })).rejects.toBeInstanceOf(UnsupportedPageError);
  });
});

describe('withTranscript', () => {
  const video = { url: 'https://www.youtube.com/watch?v=aircAruvnKk', title: 'V', kind: 'video' as const, content: 'V\n\nDescription.' };

  it('CA-8 : ajoute la transcription après la description', async () => {
    executeScript.mockResolvedValue([{ result: 'Bonjour à tous.' }]);
    expect(await withTranscript(7, video)).toEqual({ ...video, content: 'V\n\nDescription.\n\nTranscription de la vidéo :\nBonjour à tous.', transcript: true });
  });
  it('CA-8 : reste dans la limite de 100 000 caractères', async () => {
    executeScript.mockResolvedValue([{ result: 'x'.repeat(150_000) }]);
    expect((await withTranscript(7, video)).content).toHaveLength(100_000);
  });
  it('CA-9 : sans transcription, ou onglet fermé → page inchangée', async () => {
    executeScript.mockResolvedValueOnce([{ result: null }]).mockRejectedValueOnce(new Error('No tab'));
    expect(await withTranscript(7, video)).toEqual(video);
    expect(await withTranscript(7, video)).toEqual(video);
  });
  it('une page qui n’est pas une vidéo YouTube n’est pas touchée', async () => {
    await withTranscript(7, { ...video, url: 'https://exemple.fr/a' });
    expect(executeScript).not.toHaveBeenCalled();
  });
});
