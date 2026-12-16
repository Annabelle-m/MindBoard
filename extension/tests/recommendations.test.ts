// Centres d'intérêt et recommandations (A-09). Spec : docs/specs/recommandations.md.
import { beforeEach, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { ApiError } from '../src/lib/api';
import { addPreference, deletePreference, listPreferences, preferenceErrorMessage, setFrequency } from '../src/lib/preferences';
import { answerRecommendation, loadRecommendations, recommendationErrorMessage, refreshRecommendations } from '../src/lib/recommendations';

let fetchMock: ReturnType<typeof vi.fn>;
const reply = (status: number, body: unknown) => fetchMock.mockImplementation(async () => new Response(status === 204 ? null : JSON.stringify(body), { status }));
const call = () => {
  const [url, init] = fetchMock.mock.calls.at(-1)!;
  return [init.method, url.replace('https://mindboard-api-a8lr.onrender.com', ''), init.body && JSON.parse(init.body)];
};

beforeEach(() => {
  installFakeChrome({ token: 'jeton' });
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

it('CA-13 : ajouter, lister, changer la fréquence et supprimer un centre d’intérêt', async () => {
  const preference = { id: 4, name: 'SQL', frequency: 'weekly', created_at: '' };
  reply(201, { preference });
  expect(await addPreference('SQL', 'weekly')).toEqual(preference);
  expect(call()).toEqual(['POST', '/preferences', { name: 'SQL', frequency: 'weekly' }]);
  reply(200, { preferences: [preference] });
  expect(await listPreferences()).toEqual([preference]);
  reply(200, { preference });
  await setFrequency(4, 'daily');
  expect(call()).toEqual(['PATCH', '/preferences/4', { frequency: 'daily' }]);
  reply(204, null);
  await deletePreference(4);
  expect(call()).toEqual(['DELETE', '/preferences/4', undefined]);
});

it('CA-13 : messages clairs pour un nom en double, trop long, ou trop de sujets', () => {
  expect(preferenceErrorMessage(new ApiError(409, 'PREFERENCE_EXISTS', 'x'))).toBe('Vous avez déjà ce centre d\'intérêt.');
  expect(preferenceErrorMessage(new ApiError(409, 'TOO_MANY_PREFERENCES', 'x'))).toBe('10 centres d\'intérêt au plus : supprimez-en un d\'abord.');
  expect(preferenceErrorMessage(new ApiError(400, 'VALIDATION_ERROR', 'x'))).toBe('Le nom doit faire de 1 à 80 caractères.');
});

it('CA-14 à CA-16 : lire, renouveler, puis garder ou supprimer', async () => {
  const body = { recommendations: [{ id: 1 }], preferences: 2, due: 1 };
  reply(200, body);
  expect(await loadRecommendations()).toEqual(body);
  expect(call()).toEqual(['GET', '/recommendations', undefined]);
  expect(await refreshRecommendations()).toEqual(body);
  expect(call()).toEqual(['POST', '/recommendations/refresh', undefined]);
  reply(204, null);
  await answerRecommendation(1, 'dismissed');
  expect(call()).toEqual(['PATCH', '/recommendations/1', { status: 'dismissed' }]);
});

it('CA-14 : recherche ou IA indisponible → message clair', () => {
  expect(recommendationErrorMessage(new ApiError(503, 'LLM_UNAVAILABLE', 'x'))).toBe("Les services d'IA sont indisponibles, réessayez plus tard.");
  expect(recommendationErrorMessage(new ApiError(503, 'SEARCH_UNAVAILABLE', 'x'))).toBe('Les recherches sont indisponibles, réessayez plus tard.');
});
