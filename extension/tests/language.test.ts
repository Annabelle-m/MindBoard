// Langue des résumés et des cours (génération CA-35, CA-36).
import { readFileSync } from 'node:fs';
import { beforeEach, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { COURSE_SECTIONS, getLanguage, languageName, LANGUAGES, setLanguage } from '../src/lib/language';

beforeEach(() => installFakeChrome({ token: 'jeton' }));

it('CA-36 : lit et enregistre la langue du compte', async () => {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ language: 'es' })));
  vi.stubGlobal('fetch', fetchMock);
  expect(await getLanguage()).toBe('es');
  await setLanguage('de');
  expect(fetchMock.mock.calls.at(-1)).toMatchObject(['https://mindboard-api-a8lr.onrender.com/me/language', { method: 'PUT', body: '{"language":"de"}' }]);
  expect(languageName('de')).toBe('allemand');
});

it('CA-35 : reconnaît les titres de phases que l’API demande, dans chaque langue', () => {
  const source = readFileSync(new URL('../../api/src/languages.ts', import.meta.url), 'utf8');
  for (const [language] of LANGUAGES) {
    const line = new RegExp(`^  ${language}: \\{ objectives.*$`, 'm').exec(source)![0];
    for (const phase of ['scenario', 'exercises', 'answers'] as const) {
      const title = new RegExp(`${phase}: '([^']+)'`).exec(line)![1]!;
      expect([language, title, COURSE_SECTIONS[phase].test(`${title} : un cas`)]).toEqual([language, title, true]);
    }
  }
  expect(COURSE_SECTIONS.answers.test('Answering machines')).toBe(false);
  expect(COURSE_SECTIONS.exercises.test('Explication : les exercices')).toBe(false);
});
