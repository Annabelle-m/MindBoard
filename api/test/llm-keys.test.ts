import { Writable } from 'node:stream';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.ts';
import { createPool } from '../src/db.ts';
import { asOwner, testConfig } from './helpers/db.ts';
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

const add = (user: Session, payload: object = body) => user.request('POST', '/me/llm-keys', payload);
const save = async (user: Session, payload: object = body) => {
  const res = await add(user, payload);
  expect(res.statusCode).toBe(201);
  return res;
};
const read = (user: Session) => user.request('GET', '/me/llm-keys');
const list = async (user: Session): Promise<{ id: number; key_last4: string; active: boolean }[]> => (await read(user)).json().llm_keys;
const idOf = (res: { json(): { llm_key: { id: number } } }) => res.json().llm_key.id;
const activate = (user: Session, id: number, active = true) => user.request('PATCH', `/me/llm-keys/${id}`, { active });
const rows = async () => (await pool.query('SELECT * FROM user_llm_keys ORDER BY id')).rows;

it.each([['GET', ''], ['POST', ''], ['PATCH', '/1'], ['DELETE', '/1']] as const)('CA-8 : %s /me/llm-keys%s exige un jeton', async (method, path) => {
  expect((await app.inject({ method, url: `/me/llm-keys${path}` })).statusCode).toBe(401);
});

describe('enregistrer, consulter, supprimer', () => {
  it('CA-1 : POST renvoie les 4 derniers caractères, la clé est chiffrée en base', async () => {
    const expected = { id: expect.any(Number), base_url: BASE_URL, model: 'modele-user', key_last4: '1234', active: true, updated_at: expect.any(String) };
    expect((await save(ana)).json()).toEqual({ llm_key: expected });
    expect((await read(ana)).json()).toEqual({ llm_keys: [expected] });

    const [row] = await rows();
    expect(row.user_id).toBe(ana.id);
    for (const column of Object.values(row)) {
      const value = Buffer.isBuffer(column) ? column.toString('latin1') : String(column);
      expect(value).not.toContain(KEY);
    }
  });

  it('CA-2 : la même clé enregistrée deux fois donne deux IV et deux chiffrés différents', async () => {
    await save(ana);
    await save(ana);
    const [first, second] = await rows();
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
  ])('%s → 400, les clés précédentes sont intactes (CA-9)', async (_label, change, field, issue) => {
    const refused = { ...body, ...change };
    expect((await add(ana, refused)).statusCode).toBe(400);
    expect(await rows()).toEqual([]);

    await save(ana);
    const before = await rows();
    const res = await add(ana, refused);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details).toEqual([{ field, issue }]);
    expect(await rows()).toEqual(before);
  });

  it('CA-10 : les « / » finaux de l’adresse sont retirés', async () => {
    expect((await save(ana, { ...body, base_url: 'https://autre.exemple/api//' })).json().llm_key.base_url).toBe('https://autre.exemple/api');
  });

  it('CA-5 : liste vide sans clé ; DELETE → 204, puis 404', async () => {
    expect((await read(ana)).json()).toEqual({ llm_keys: [] });
    const url = `/me/llm-keys/${idOf(await save(ana))}`;
    expect((await ana.request('DELETE', url)).statusCode).toBe(204);
    expect((await ana.request('DELETE', url)).json().error.code).toBe('NOT_FOUND');
    expect(await rows()).toEqual([]);
  });

  it('CA-8 : les clés d’un autre ne sont ni visibles, ni supprimées, ni modifiées', async () => {
    const id = idOf(await save(ana));
    const own = idOf(await save(tom, { ...body, api_key: 'sk-cle-de-tom-5678' }));
    const before = await rows();
    expect((await list(tom)).map((key) => key.id)).toEqual([own]);
    for (const active of [true, false]) expect((await activate(tom, id, active)).statusCode).toBe(404);
    expect((await tom.request('DELETE', `/me/llm-keys/${id}`)).statusCode).toBe(404);
    expect(await rows()).toEqual(before); // la clé active de Tom l'est restée
  });
});

describe('choisir la clé utilisée', () => {
  const active = async (user: Session) => (await list(user)).map((key) => [key.key_last4, key.active]);
  const two = async () => [idOf(await save(ana)), idOf(await save(ana, { ...body, api_key: 'sk-seconde-cle-9876' }))] as const;

  it('CA-14 : ajouter une clé l’active et garde l’autre ; activer l’une désactive l’autre', async () => {
    const [first] = await two();
    expect(await active(ana)).toEqual([['1234', false], ['9876', true]]);
    expect((await activate(ana, first)).json().llm_key).toMatchObject({ id: first, active: true });
    expect(await active(ana)).toEqual([['1234', true], ['9876', false]]);
  });

  it('CA-15 : désactiver ou supprimer la clé active → aucune active, les autres conservées', async () => {
    const [first, second] = await two();
    expect((await activate(ana, second, false)).json().llm_key.active).toBe(false);
    expect(await active(ana)).toEqual([['1234', false], ['9876', false]]);
    await activate(ana, second);
    await ana.request('DELETE', `/me/llm-keys/${second}`);
    expect(await active(ana)).toEqual([['1234', false]]);
    expect((await activate(ana, first)).statusCode).toBe(200);
  });

  it('CA-14 : PostgreSQL refuse deux clés actives ; deux activations simultanées n’en laissent qu’une', async () => {
    const [first, second] = await two();
    await expect(pool.query('UPDATE user_llm_keys SET is_active = true WHERE user_id = $1', [ana.id]))
      .rejects.toMatchObject({ constraint: 'user_llm_keys_one_active' });
    const answers = await Promise.all([first, second, first, second].map((id) => activate(ana, id)));
    expect(answers.map((res) => res.statusCode)).toEqual([200, 200, 200, 200]);
    expect((await list(ana)).filter((key) => key.active)).toHaveLength(1);
  });

  it('CA-14 : clé inconnue ou corps invalide → l’ancienne reste active', async () => {
    await save(ana);
    expect((await activate(ana, 999_999)).statusCode).toBe(404);
    const { id } = (await list(ana))[0]!;
    for (const payload of [{}, { active: 'oui' }, { active: true, model: 'x' }]) {
      expect((await ana.request('PATCH', `/me/llm-keys/${id}`, payload)).statusCode).toBe(400);
    }
    expect(await active(ana)).toEqual([['1234', true]]);
  });

  it('CA-17 : la sixième clé est refusée, rien ne change', async () => {
    for (let n = 0; n < 5; n++) await save(ana);
    const before = await rows();
    const res = await add(ana);
    expect([res.statusCode, res.json().error.code]).toEqual([409, 'TOO_MANY_KEYS']);
    expect(await rows()).toEqual(before);
  });
});

describe('génération avec la clé de l’utilisateur', () => {
  const answer = { text: JSON.stringify({ title: 'Titre', sections: [{ title: 'T', content: 'C' }] }) };
  const generate = async (user: Session, server = app) => {
    const card = await user.request('POST', '/cards', {
      url: `https://exemple.fr/${user.id}/${llm.requests.length}`, title: 'Titre', kind: 'article', content: 'Contenu',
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

  it('CA-18 : sa clé n’a plus de crédits (429, 402) → le relais gratuit répond, et la réponse le signale', async () => {
    await save(ana);
    llm.replies.gemini = answer;
    for (const status of [429, 402]) {
      llm.replies.user = { status };
      const res = await generate(ana);
      expect([res.statusCode, res.json().generation.provider, res.headers['x-llm-warning']]).toEqual([201, 'gemini', 'user-key-quota']);
    }
  });

  it('CA-18 : sa clé refusée pour une autre raison, ou qui répond → aucun avertissement', async () => {
    await save(ana);
    llm.replies.gemini = answer;
    llm.replies.user = { status: 401 };
    expect((await generate(ana)).headers['x-llm-warning']).toBeUndefined();
    llm.replies.user = answer;
    expect((await generate(ana)).headers['x-llm-warning']).toBeUndefined();
  });

  it('CA-19 : sa clé et le service gratuit sont à sec → 503 LLM_QUOTA_EXCEEDED, qui nomme sa clé', async () => {
    await save(ana);
    llm.replies.user = { status: 402 };
    llm.replies.gemini = { status: 429 };
    const res = await generate(ana);
    expect([res.statusCode, res.json().error.code]).toEqual([503, 'LLM_QUOTA_EXCEEDED']);
    expect(res.json().error.details).toEqual({ user_key_exhausted: true, free_service_exhausted: true });
    expect(res.json().error.message).toMatch(/Votre clé API n’a plus de crédits/);
  });

  it('CA-19 : sa clé à sec, le service gratuit en panne → 503 LLM_UNAVAILABLE, qui nomme sa clé', async () => {
    await save(ana);
    llm.replies.user = { status: 429 };
    llm.replies.gemini = { status: 503 };
    const res = await generate(ana);
    expect([res.statusCode, res.json().error.code]).toEqual([503, 'LLM_UNAVAILABLE']);
    expect(res.json().error.details).toEqual({ user_key_exhausted: true, free_service_exhausted: false });
    expect(res.json().error.message).toMatch(/Votre clé API n’a plus de crédits/);
  });

  it('CA-15 : une clé désactivée n’est jamais appelée ; réactivée, elle resert', async () => {
    llm.replies.user = answer;
    llm.replies.gemini = answer;
    const id = idOf(await save(ana));
    await activate(ana, id, false);
    expect((await generate(ana)).json().generation.provider).toBe('gemini');
    expect(called()).toEqual(['gemini']);
    await activate(ana, id);
    expect((await generate(ana)).json().generation.provider).toBe('user');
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
    // Le rôle de l'API n'a pas le droit de modifier une clé, seulement de l'activer
    const alter = 'UPDATE user_llm_keys SET key_ciphertext = set_byte(key_ciphertext, 0, get_byte(key_ciphertext, 0) # 1)';
    await expect(pool.query(alter)).rejects.toMatchObject({ code: '42501' });
    await asOwner((client) => client.query(alter));
    expect((await generate(ana)).json().generation.provider).toBe('gemini');
    expect(called()).toEqual(['gemini']);
  });

  it('CA-4 : aucune réponse ni aucun journal ne contient la clé, même en cas d’échec', async () => {
    llm.replies.user = { status: 500 };
    const saved = await save(ana);
    const responses = [
      saved,
      await read(ana),
      await activate(ana, idOf(saved)),
      await add(ana, { ...body, base_url: 'http://refuse.exemple' }),
      await add(ana, { ...body, api_key: `${KEY} ` + 'x'.repeat(500) }),
      await ana.request('GET', '/me'),
      await generate(ana),
      await ana.request('DELETE', `/me/llm-keys/${idOf(saved)}`),
    ];
    expect(responses.map((res) => res.statusCode)).toEqual([201, 200, 200, 400, 400, 200, 503, 204]);
    for (const res of responses) expect(res.body).not.toContain(KEY);
    // Les journaux ont bien été capturés, et l'échec de ce fournisseur s'y trouve
    expect(logs).toContain('"provider":"user"');
    expect(logs).not.toContain(KEY);
  });
});
