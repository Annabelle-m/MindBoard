// Cours récents, progression et exercices : appels à l'API et calculs. Spec : docs/specs/cours.md.
import { beforeEach, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { listRecentCourses, readingOf, resumeLabel, saveReading } from '../src/lib/courses';
import { createExercises, listExercises, submitAnswer } from '../src/lib/exercises';

let fetchMock: ReturnType<typeof vi.fn>;
const reply = (body: unknown) => fetchMock.mockImplementation(async () => new Response(JSON.stringify(body)));
const call = () => {
  const [url, init] = fetchMock.mock.calls.at(-1)!;
  return [init.method, url.replace('https://mindboard-api-a8lr.onrender.com', ''), init.body && JSON.parse(init.body)];
};
beforeEach(() => {
  installFakeChrome({ token: 'jeton' });
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

it('CA-5 : part des parties lues, 100 seulement quand elles le sont toutes', () => {
  expect([[0, 8], [1, 8], [2, 3], [199, 200], [8, 8], [0, 0]].map(([read, total]) => readingOf(read!, total!))).toEqual([0, 12, 66, 99, 100, 0]);
});

it('CA-4 : Commencer, Continuer ou Revoir', () => {
  expect([0, 1, 99, 100].map(resumeLabel)).toEqual(['Commencer', 'Continuer', 'Continuer', 'Revoir']);
});

it('CA-1, CA-3 : enregistre la progression et lit les cours récents', async () => {
  reply({ progress: 30 });
  expect(await saveReading(7, 40)).toBe(30); // moitié lecture, moitié exercices : calculé par l'API
  expect(call()).toEqual(['PUT', '/generations/7/progress', { read: 40 }]);
  reply({ courses: [{ id: 7 }] });
  expect(await listRecentCourses()).toEqual([{ id: 7 }]);
  expect(call()).toEqual(['GET', '/courses/recent', undefined]);
});

it('CA-6, CA-11 : lit et crée les exercices, envoie une réponse', async () => {
  reply({ exercises: [{ id: 1 }] });
  expect(await listExercises(7)).toEqual([{ id: 1 }]);
  expect(await createExercises(7)).toEqual([{ id: 1 }]);
  expect(call()).toEqual(['POST', '/generations/7/exercises', undefined]);
  reply({ attempt: { verdict: 'partial' } });
  expect(await submitAnswer(1, { answer: 'SELECT 1', output: '1' })).toEqual({ verdict: 'partial' });
  expect(call()).toEqual(['POST', '/exercises/1/attempts', { answer: 'SELECT 1', output: '1' }]);
  await submitAnswer(1, { selected: [0, 2] });
  expect(call()).toEqual(['POST', '/exercises/1/attempts', { selected: [0, 2] }]);
});
