import { Writable } from 'node:stream';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.ts';
import { createPool } from '../src/db.ts';
import { testConfig } from './helpers/db.ts';
import { startFakeLlm } from './helpers/fake-llm.ts';
import { createSession, type Session } from './helpers/session.ts';

let logs = '';
const logStream = new Writable({
  write(chunk, _encoding, done) {
    logs += chunk.toString();
    done();
  },
});

const { database, jwtSecret, llmEncryptionKey } = testConfig();
const llm = await startFakeLlm();
const pool = createPool(database);
const options = { pool, jwtSecret, llmEncryptionKey, llmProviders: [llm.provider('gemini')], logStream };
const app = buildApp(options);
let ana: Session;
let tom: Session;

const KEY = 'sk-cle-tres-secrete-d-ana-1234';
const BASE_URL = 'https://llm-utilisateur.exemple/v1';
const body = { base_url: BASE_URL, model: 'modele-user', api_key: KEY };

// L'API n'accepte que https:// : les appels vers BASE_URL sont envoyés au faux serveur local
const realFetch = globalThis.fetch;
vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
  realFetch(url.replace(BASE_URL, llm.provider('user').baseUrl), init));

beforeAll(async () => {
  ana = await createSession(app, 'ana');
  tom = await createSession(app, 'tom');
});
beforeEach(async () => {
  for (const table of ['user_llm_keys', 'generations', 'cards']) await pool.query(`DELETE FROM ${table}`);
  llm.reset();
  logs = '';
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await app.close();
  await pool.end();
  await llm.close();
});

const put = (user: Session, payload: object = body) => user.request('PUT', '/me/llm-key', payload);
const save = async (user: Session, payload: object = body) => {
  const res = await put(user, payload);
  expect(res.statusCode).toBe(200);
  return res;
};
const read = (user: Session) => user.request('GET', '/me/llm-key');
const rows = async () => (await pool.query('SELECT * FROM user_llm_keys ORDER BY user_id')).rows;

it.each(['GET', 'PUT', 'DELETE'] as const)('CA-8 : %s /me/llm-key exige un jeton', async (method) => {
  expect((await app.inject({ method, url: '/me/llm-key' })).statusCode).toBe(401);
});

describe('enregistrer, consulter, supprimer', () => {
  it('CA-1 : PUT renvoie les 4 derniers caractères, la clé est chiffrée en base', async () => {
    const expected = { llm_key: { base_url: BASE_URL, model: 'modele-user', key_last4: '1234', updated_at: expect.any(String) } };
    expect((await save(ana)).json()).toEqual(expected);
    expect((await read(ana)).json()).toEqual(expected);

    const [row] = await rows();
    expect(row.user_id).toBe(ana.id);
    for (const column of Object.values(row)) {
      const value = Buffer.isBuffer(column) ? column.toString('latin1') : String(column);
      expect(value).not.toContain(KEY);
    }
  });

  it('CA-2 : la même clé enregistrée deux fois donne deux IV et deux chiffrés différents', async () => {
    await save(ana);
    const [first] = await rows();
    await save(ana);
    const [second] = await rows();
    expect(second.key_iv).not.toEqual(first.key_iv);
    expect(second.key_ciphertext).not.toEqual(first.key_ciphertext);
  });

  it.each<[string, object, string, string]>([
    ['CA-3 : http://', { base_url: 'http://llm.exemple/v1' }, 'base_url', 'invalid_format'],
    ['CA-3 : adresse illisible', { base_url: 'https://' }, 'base_url', 'invalid_format'],
    ['CA-3 : adresse trop longue', { base_url: `https://llm.exemple/${'x'.repeat(500)}` }, 'base_url', 'too_big'],
    ['CA-3 : espace dans l’adresse', { base_url: 'https://llm.exemple/v 1' }, 'base_url', 'invalid_format'],
    ['CA-10 : identifiant dans l’adresse', { base_url: 'https://moi:secret@llm.exemple/v1' }, 'base_url', 'invalid_format'],
    ['CA-10 : requête dans l’adresse', { base_url: 'https://llm.exemple/v1?key=secret' }, 'base_url', 'invalid_format'],
    ['CA-10 : fragment dans l’adresse', { base_url: 'https://llm.exemple/v1#secret' }, 'base_url', 'invalid_format'],
    ['CA-3 : clé trop courte', { api_key: '1234567' }, 'api_key', 'too_small'],
    ['CA-3 : clé trop longue', { api_key: 'x'.repeat(501) }, 'api_key', 'too_big'],
    ['CA-3 : saut de ligne dans la clé', { api_key: 'sk-12345\nX-Autre: 1' }, 'api_key', 'invalid_format'],
    ['CA-3 : clé absente', { api_key: undefined }, 'api_key', 'required'],
    ['CA-3 : modèle vide', { model: '  ' }, 'model', 'too_small'],
    ['CA-3 : champ inconnu', { user_id: 1 }, 'user_id', 'unknown'],
  ])('%s → 400, la clé précédente est intacte (CA-9)', async (_label, change, field, issue) => {
    const refused = { ...body, ...change };
    expect((await put(ana, refused)).statusCode).toBe(400);
    expect(await rows()).toEqual([]);

    await save(ana);
    const before = await rows();
    const res = await put(ana, refused);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details).toEqual([{ field, issue }]);
    expect(await rows()).toEqual(before);
  });

  it('CA-9, CA-10 : un second PUT remplace tout, sur une seule ligne, sans « / » final', async () => {
    await save(ana);
    await save(ana, { base_url: 'https://autre.exemple/api//', model: 'autre', api_key: 'sk-nouvelle-9876' });
    expect((await read(ana)).json().llm_key)
      .toMatchObject({ base_url: 'https://autre.exemple/api', model: 'autre', key_last4: '9876' });
    expect(await rows()).toHaveLength(1);
  });

  it('CA-5 : 404 sans clé ; DELETE → 204, puis 404', async () => {
    expect((await read(ana)).statusCode).toBe(404);
    expect((await ana.request('DELETE', '/me/llm-key')).statusCode).toBe(404);
    await save(ana);
    expect((await ana.request('DELETE', '/me/llm-key')).statusCode).toBe(204);
    expect((await read(ana)).json().error.code).toBe('NOT_FOUND');
    expect(await rows()).toEqual([]);
  });

  it('CA-8 : la clé d’un autre n’est ni visible, ni supprimée, ni modifiée', async () => {
    await save(ana);
    const before = await rows();
    expect((await read(tom)).statusCode).toBe(404);
    expect((await tom.request('DELETE', '/me/llm-key')).statusCode).toBe(404);
    expect(await rows()).toEqual(before);

    await save(tom, { ...body, api_key: 'sk-cle-de-tom-5678' });
    expect((await read(ana)).json().llm_key.key_last4).toBe('1234');
    expect((await read(tom)).json().llm_key.key_last4).toBe('5678');
  });
});

describe('génération avec la clé de l’utilisateur', () => {
  const answer = { text: JSON.stringify({ title: 'Titre', sections: [{ title: 'T', content: 'C' }] }) };
  const generate = async (user: Session, server = app) => {
    const card = await user.request('POST', '/cards', {
      url: `https://exemple.fr/${user.id}`, title: 'Titre', kind: 'article', content: 'Contenu',
    });
    return server.inject({
      method: 'POST', url: '/generations', headers: user.headers,
      payload: { kind: 'summary', card_ids: [card.json().card.id] },
    });
  };
  const called = () => llm.requests.map((request) => request.provider);

  it('CA-6 : son fournisseur est appelé en premier, avec sa clé et son modèle', async () => {
    llm.replies.user = answer;
    llm.replies.gemini = answer;
    await save(ana);
    const res = await generate(ana);
    expect(res.statusCode).toBe(201);
    expect(res.json().generation).toMatchObject({ provider: 'user', model: 'modele-user' });
    expect(llm.requests).toMatchObject([
      { provider: 'user', path: 'chat/completions', authorization: `Bearer ${KEY}`, body: { model: 'modele-user' } },
    ]);
  });

  it('CA-6 : s’il échoue, le relais gratuit prend la suite, sans recevoir la clé', async () => {
    llm.replies.user = { status: 401 };
    llm.replies.gemini = answer;
    await save(ana);
    expect((await generate(ana)).json().generation.provider).toBe('gemini');
    expect(called()).toEqual(['user', 'gemini']);
    expect(llm.requests[1]!.authorization).toBe('Bearer cle-secrete-gemini');
  });

  it('CA-8 : la clé d’Ana ne sert pas aux générations de Tom', async () => {
    llm.replies.user = answer;
    llm.replies.gemini = answer;
    await save(ana);
    expect((await generate(tom)).json().generation.provider).toBe('gemini');
    expect(called()).toEqual(['gemini']);
  });

  it('CA-11 : clé maître changée → relais gratuit, incident journalisé', async () => {
    llm.replies.user = answer;
    llm.replies.gemini = answer;
    await save(ana);
    const restarted = buildApp({ ...options, llmEncryptionKey: Buffer.alloc(32, 1) });
    const res = await generate(ana, restarted);
    await restarted.close();
    expect(res.json().generation.provider).toBe('gemini');
    expect(called()).toEqual(['gemini']);
    expect(logs).toContain('clé LLM indéchiffrable');
  });

  it('CA-11 : chiffré altéré en base → relais gratuit', async () => {
    llm.replies.user = answer;
    llm.replies.gemini = answer;
    await save(ana);
    await pool.query('UPDATE user_llm_keys SET key_ciphertext = set_byte(key_ciphertext, 0, get_byte(key_ciphertext, 0) # 1)');
    expect((await generate(ana)).json().generation.provider).toBe('gemini');
    expect(called()).toEqual(['gemini']);
  });

  it('CA-4 : aucune réponse ni aucun journal ne contient la clé, même en cas d’échec', async () => {
    llm.replies.user = { status: 500 };
    const responses = [
      await save(ana),
      await read(ana),
      await put(ana, { ...body, base_url: 'http://refuse.exemple' }),
      await put(ana, { ...body, api_key: `${KEY} ` + 'x'.repeat(500) }),
      await ana.request('GET', '/me'),
      await generate(ana),
      await ana.request('DELETE', '/me/llm-key'),
    ];
    expect(responses.map((res) => res.statusCode)).toEqual([200, 200, 400, 400, 200, 503, 204]);
    for (const res of responses) expect(res.body).not.toContain(KEY);
    // Les journaux ont bien été capturés, et l'échec de ce fournisseur s'y trouve
    expect(logs).toContain('"provider":"user"');
    expect(logs).not.toContain(KEY);
  });
});
