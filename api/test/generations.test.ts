import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { createPool } from '../src/db.ts';
import { saveGeneration } from '../src/generations.ts';
import type { Generated } from '../src/llm.ts';
import { testConfig } from './helpers/db.ts';
import { startFakeLlm } from './helpers/fake-llm.ts';
import { createSession, type Session } from './helpers/session.ts';

const { database, jwtSecret, llmEncryptionKey } = testConfig();
const llm = await startFakeLlm();
const pool = createPool(database);
const app = buildApp({ pool, jwtSecret, llmEncryptionKey, llmProviders: [llm.provider('gemini'), llm.provider('groq')] });
let ana: Session;
let tom: Session;

beforeAll(async () => {
  ana = await createSession(app, 'ana');
  tom = await createSession(app, 'tom');
});
beforeEach(async () => {
  for (const table of ['generations', 'cards']) await pool.query(`DELETE FROM ${table}`);
  llm.reset();
  llm.replies.gemini = { text: JSON.stringify(course) };
});
afterAll(async () => {
  await app.close();
  await pool.end();
  await llm.close();
});

/** Six sections, dans un ordre qui n'est ni alphabétique ni numérique. */
const course = {
  title: 'Les transactions',
  sections: ['Objectifs', 'Notions', 'Atomicité', 'Exemples', 'Zoom', 'Points à retenir']
    .map((title) => ({ title, content: `Contenu de **${title}**` })),
};
const numbered = <T extends object>(items: T[]) => items.map((item, position) => ({ position, ...item }));

const createCard = async (user: Session, path: string): Promise<{ id: number; url: string; title: string }> => {
  const res = await user.request('POST', '/cards', {
    url: `https://exemple.fr/${path}`, title: `Titre ${path}`, kind: 'article', content: `Contenu ${path}`,
  });
  expect(res.statusCode).toBe(201);
  return res.json().card;
};
const asSource = ({ id, url, title }: { id: number; url: string; title: string }) => ({ card_id: id, url, title });
const post = (user: Session, card_ids: unknown, kind = 'course') => user.request('POST', '/generations', { kind, card_ids });
const createGeneration = async (user: Session, card_ids: number[], kind = 'course') => {
  const res = await post(user, card_ids, kind);
  expect(res.statusCode).toBe(201);
  return res.json().generation;
};
const countRows = async () => (await pool.query(`SELECT
  (SELECT count(*) FROM generations) AS generations,
  (SELECT count(*) FROM generation_sources) AS sources,
  (SELECT count(*) FROM sections) AS sections`)).rows[0];
const NOTHING = { generations: 0, sources: 0, sections: 0 };

it.each([
  ['GET', '/generations'], ['POST', '/generations'], ['GET', '/generations/1'], ['DELETE', '/generations/1'],
] as const)('%s %s exige un jeton', async (method, url) => {
  expect((await app.inject({ method, url })).statusCode).toBe(401);
});

describe('POST /generations', () => {
  it('CA-1, CA-2 : sources dans l’ordre demandé, sections dans l’ordre du LLM', async () => {
    const [a, b, c] = [await createCard(ana, 'a'), await createCard(ana, 'b'), await createCard(ana, 'c')];
    const res = await post(ana, [b.id, c.id, a.id]);
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({
      generation: {
        id: expect.any(Number), kind: 'course', title: course.title, provider: 'gemini', model: 'modele-gemini', language: 'fr',
        created_at: expect.any(String),
        sources: numbered([b, c, a].map(asSource)),
        sections: numbered(course.sections),
      },
    });
    // Le LLM reçoit aussi les pages dans cet ordre
    const prompt = llm.requests[0]!.body.messages[1]!.content;
    expect([...prompt.matchAll(/Contenu (\w)/g)].map((match) => match[1])).toEqual(['b', 'c', 'a']);
  });

  it('CA-3 : le LLM 1 répond 429 → le LLM 2 est enregistré', async () => {
    llm.replies.gemini = { status: 429 };
    llm.replies.groq = { text: JSON.stringify(course) };
    const card = await createCard(ana, 'a');
    expect(await createGeneration(ana, [card.id], 'summary'))
      .toMatchObject({ kind: 'summary', provider: 'groq', model: 'modele-groq' });
  });

  it('CA-5 : tous échouent → 503, rien en base', async () => {
    llm.replies.gemini = { status: 503 };
    llm.replies.groq = { text: 'pas du JSON' };
    const card = await createCard(ana, 'a');
    const res = await post(ana, [card.id]);
    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe('LLM_UNAVAILABLE');
    expect(await countRows()).toEqual(NOTHING);
  });

  it('CA-6 : carte d’un autre ou absente → 404, sans appel au LLM ni écriture', async () => {
    const own = await createCard(ana, 'a');
    const foreign = await createCard(tom, 'b');
    for (const id of [foreign.id, 999_999]) {
      const res = await post(ana, [own.id, id]);
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('NOT_FOUND');
    }
    expect(llm.requests).toEqual([]);
    expect(await countRows()).toEqual(NOTHING);
  });

  it.each<[string, object, string, string]>([
    ['aucune carte', { card_ids: [] }, 'card_ids', 'too_small'],
    ['11 cartes', { card_ids: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] }, 'card_ids', 'too_big'],
    ['doublon', { card_ids: [1, 2, 1] }, 'card_ids', 'invalid_value'],
    ['identifiant en texte', { card_ids: ['1'] }, 'card_ids.0', 'invalid_type'],
    ['cartes absentes', { card_ids: undefined }, 'card_ids', 'required'],
    ['type inconnu', { kind: 'quiz' }, 'kind', 'invalid_value'],
    ['champ inconnu', { provider: 'groq' }, 'provider', 'unknown'],
  ])('CA-7 : %s → 400, sans appel au LLM', async (_name, change, field, issue) => {
    const res = await ana.request('POST', '/generations', { kind: 'course', card_ids: [1], ...change });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details).toEqual([{ field, issue }]);
    expect(llm.requests).toEqual([]);
  });

  it('CA-22 : aucune connexion à la base n’est occupée pendant l’appel au LLM', async () => {
    const card = await createCard(ana, 'a');
    let busy: number | undefined;
    llm.replies.gemini = async () => {
      busy = pool.totalCount - pool.idleCount;
      return { text: JSON.stringify(course) };
    };
    await createGeneration(ana, [card.id]);
    expect(busy).toBe(0);
  });

  it('CA-23 : carte supprimée pendant l’appel au LLM → 404, rien en base', async () => {
    const kept = await createCard(ana, 'a');
    const removed = await createCard(ana, 'b');
    llm.replies.gemini = async () => {
      await ana.request('DELETE', `/cards/${removed.id}`);
      return { text: JSON.stringify(course) };
    };
    const res = await post(ana, [kept.id, removed.id]);
    expect(res.statusCode).toBe(404);
    expect(await countRows()).toEqual(NOTHING);
  });
});

describe('CA-8 : transaction annulée après la première écriture', () => {
  const generated: Generated = { ...course, provider: 'groq', model: 'm' };
  const save = (cardIds: number[], change: Partial<Generated> = {}) =>
    saveGeneration(pool, { userId: ana.id, kind: 'course', cardIds, generated: { ...generated, ...change } });

  it('la 4ᵉ section échoue → ni génération, ni sources, ni les 3 premières sections', async () => {
    const card = await createCard(ana, 'a');
    const sections = course.sections.map((section, index) => (index === 3 ? { ...section, title: ' ' } : section));
    await expect(save([card.id], { sections })).rejects.toMatchObject({ constraint: 'sections_title_len' });
    expect(await countRows()).toEqual(NOTHING);
  });

  it('la 2ᵉ source est la carte d’un autre → rien n’est conservé', async () => {
    const own = await createCard(ana, 'a');
    const foreign = await createCard(tom, 'b');
    await expect(save([own.id, foreign.id])).rejects.toMatchObject({ constraint: 'generation_sources_card_fk' });
    expect(await countRows()).toEqual(NOTHING);
  });

  it.each(['user', 'gemini', 'openrouter', 'groq'] as const)('la base accepte le fournisseur « %s »', async (provider) => {
    const card = await createCard(ana, 'a');
    await save([card.id], { provider });
    expect((await pool.query('SELECT provider FROM generations')).rows).toEqual([{ provider }]);
  });

  it('après une annulation, la connexion est rendue et la même écriture corrigée réussit', async () => {
    const card = await createCard(ana, 'a');
    for (let i = 0; i < 12; i++) await expect(save([card.id], { sections: [{ title: '', content: 'x' }] })).rejects.toThrow();
    expect(pool.totalCount - pool.idleCount).toBe(0);
    await save([card.id]);
    expect(await countRows()).toEqual({ generations: 1, sources: 1, sections: 6 });
  });
});

describe('consultation et suppression', () => {
  it('CA-10 : les plus récentes d’abord, filtrables par carte, sans celles des autres', async () => {
    const [a, b] = [await createCard(ana, 'a'), await createCard(ana, 'b')];
    const first = await createGeneration(ana, [a.id]);
    const second = await createGeneration(ana, [b.id, a.id], 'summary');
    const third = await createGeneration(ana, [b.id]);
    const foreign = await createCard(tom, 'a');
    await createGeneration(tom, [foreign.id]);

    const list = async (query = '') => (await ana.request('GET', `/generations${query}`)).json().generations;
    const summary = ({ sources: _s, sections: _c, ...rest }: Record<string, unknown>) => rest;
    expect(await list()).toEqual([third, second, first].map(summary));
    expect(await list(`?card_id=${a.id}`)).toEqual([second, first].map(summary));
    expect(await list(`?card_id=${foreign.id}`)).toEqual([]);
    expect((await ana.request('GET', '/generations?card_id=abc')).statusCode).toBe(400);
  });

  it('CA-11 : relit la génération à l’identique, sources et sections triées', async () => {
    const [a, b] = [await createCard(ana, 'a'), await createCard(ana, 'b')];
    const generation = await createGeneration(ana, [b.id, a.id]);
    const res = await ana.request('GET', `/generations/${generation.id}`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ generation });
  });

  it('CA-11 : la génération d’un autre répond comme une génération absente, et reste en place', async () => {
    const card = await createCard(tom, 'a');
    const { id } = await createGeneration(tom, [card.id]);
    const before = await countRows();
    for (const method of ['GET', 'DELETE'] as const) {
      const foreign = await ana.request(method, `/generations/${id}`);
      const missing = await ana.request(method, '/generations/999999');
      expect(foreign.statusCode).toBe(404);
      expect(foreign.body).toBe(missing.body);
    }
    expect(await countRows()).toEqual(before);
  });

  it('CA-12 : supprimer une génération retire ses sources et sections, pas les cartes ni les autres générations', async () => {
    const card = await createCard(ana, 'a');
    const removed = await createGeneration(ana, [card.id]);
    await createGeneration(ana, [card.id]);
    const res = await ana.request('DELETE', `/generations/${removed.id}`);
    expect(res.statusCode).toBe(204);
    expect((await ana.request('GET', `/generations/${removed.id}`)).statusCode).toBe(404);
    expect(await countRows()).toEqual({ generations: 1, sources: 1, sections: 6 });
    expect((await ana.request('GET', `/cards/${card.id}`)).statusCode).toBe(200);
  });

  it('CA-13 : supprimer une carte source garde la génération, sans cette source', async () => {
    const [a, b] = [await createCard(ana, 'a'), await createCard(ana, 'b')];
    const generation = await createGeneration(ana, [a.id, b.id]);
    await ana.request('DELETE', `/cards/${a.id}`);
    const res = await ana.request('GET', `/generations/${generation.id}`);
    expect(res.json()).toEqual({ generation: { ...generation, sources: [{ position: 1, ...asSource(b) }] } });
  });
});

describe('niveau d’un cours ou d’un résumé', () => {
  const full = ['Objectifs', 'Explication', 'Mise en situation', 'Exercices', 'Corrigés'].map((title) => ({ title, content: 'x' }));

  it.each([['beginner', 'débutant'], ['experienced', 'expérimenté'], ['expert', 'expert']])('CA-29 : %s est rappelé dans le titre', async (level, label) => {
    llm.replies.gemini = { text: JSON.stringify({ title: 'Les index', sections: full }) };
    const { id } = await createCard(ana, 'niveau');
    const res = await ana.request('POST', '/generations', { kind: 'course', level, card_ids: [id] });
    expect(res.statusCode).toBe(201);
    expect(res.json().generation.title).toBe(`Les index (niveau ${label})`);
  });

  it('CA-29 : le niveau d’un résumé est aussi rappelé, sans exiger les phases d’un cours', async () => {
    llm.replies.gemini = { text: JSON.stringify({ title: 'Les index', sections: [{ title: 'L’essentiel', content: 'x' }] }) };
    const { id } = await createCard(ana, 'resume');
    const res = await ana.request('POST', '/generations', { kind: 'summary', level: 'beginner', card_ids: [id] });
    expect(res.statusCode).toBe(201);
    expect(res.json().generation).toMatchObject({ kind: 'summary', title: 'Les index (niveau débutant)' });
  });

  it('CA-29 : un titre très long reste dans la limite de la base', async () => {
    llm.replies.gemini = { text: JSON.stringify({ title: 'x'.repeat(300), sections: full }) };
    const { id } = await createCard(ana, 'long');
    const res = await ana.request('POST', '/generations', { kind: 'course', level: 'expert', card_ids: [id] });
    expect(res.statusCode).toBe(201);
    expect(res.json().generation.title).toMatch(/^x+… \(niveau expert\)$/);
    expect(res.json().generation.title.length).toBeLessThanOrEqual(300);
  });

  it.each([{ kind: 'course', level: 'genius' }, { kind: 'summary', level: 'genius' }])('CA-26 : %o → 400, sans appel au LLM', async (body) => {
    const { id } = await createCard(ana, 'refus');
    const res = await ana.request('POST', '/generations', { ...body, card_ids: [id] });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details).toEqual([expect.objectContaining({ field: 'level' })]);
    expect(llm.requests).toEqual([]);
    expect(await countRows()).toEqual(NOTHING);
  });
});

describe('CA-34 : langue du texte', () => {
  it('celle du compte au moment de la génération, demandée à l’IA et enregistrée', async () => {
    const { id } = await createCard(ana, 'langue');
    await ana.request('PUT', '/me/language', { language: 'en' });
    const english = await createGeneration(ana, [id], 'summary');
    const system = llm.requests.at(-1)!.body.messages[0]!.content;
    await ana.request('PUT', '/me/language', { language: 'fr' });
    expect([english.language, system.includes('Écris en anglais')]).toEqual(['en', true]);
    expect((await ana.request('GET', '/generations')).json().generations[0]).toMatchObject({ id: english.id, language: 'en' });
    expect((await createGeneration(ana, [id], 'summary')).language).toBe('fr');
    await expect(pool.query("INSERT INTO generations (user_id, kind, title, provider, model, language) VALUES ($1, 'course', 't', 'gemini', 'm', 'xx')", [ana.id]))
      .rejects.toMatchObject({ constraint: 'generations_language_check' });
  });
});

describe('longueur d’un résumé', () => {
  const ask = (body: object) => ana.request('POST', '/generations', body);
  it.each([['short', 'concis'], ['detailed', 'détaillé']])('CA-37, CA-38 : %s → titre « (%s, niveau …) »', async (length, label) => {
    const { id } = await createCard(ana, length);
    const titles = [];
    for (const level of ['expert', undefined]) titles.push((await ask({ kind: 'summary', length, level, card_ids: [id] })).json().generation.title);
    expect(titles).toEqual([`Les transactions (${label}, niveau expert)`, `Les transactions (${label})`]);
  });

  it('CA-37 : longueur inconnue, ou pour un cours → 400, sans appel au LLM', async () => {
    const { id } = await createCard(ana, 'longueur');
    llm.requests.length = 0;
    for (const body of [{ kind: 'summary', length: 'long' }, { kind: 'course', length: 'short' }]) {
      const res = await ask({ ...body, card_ids: [id] });
      expect([res.statusCode, res.json().error.details]).toEqual([400, [{ field: 'length', issue: 'invalid_value' }]]);
    }
    expect(llm.requests).toHaveLength(0);
  });
});
