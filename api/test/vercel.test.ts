// Point d'entrée de Vercel (spec docs/specs/socle-api.md, CA-10), appelé comme le fait la plateforme :
// une vraie requête HTTP remise à la fonction exportée.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { TEST_JWT_SECRET } from './helpers/db.ts';

let server: Server;
let url: string;

beforeAll(async () => {
  // La fonction lit process.env : la diriger vers la base de test, sans fournisseur LLM
  vi.stubEnv('POSTGRES_DB', process.env.POSTGRES_TEST_DB);
  vi.stubEnv('JWT_SECRET', TEST_JWT_SECRET);
  for (const name of ['GROQ', 'OPENROUTER', 'GEMINI']) vi.stubEnv(`${name}_API_KEY`, '');
  const { default: handler } = await import('../api/index.ts');
  server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  vi.unstubAllEnvs();
});

describe('CA-10 : point d\'entrée de Vercel', () => {
  it('GET /health répond 200', async () => {
    const res = await fetch(`${url}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('garde le chemin, la méthode et le corps de la requête', async () => {
    const res = await fetch(`${url}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'inconnue@exemple.fr', password: 'mot-de-passe-faux' }),
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: { code: expect.any(String) } });
  });

  it('une route protégée sans jeton est refusée, une route inconnue renvoie 404', async () => {
    expect((await fetch(`${url}/cards`)).status).toBe(401);
    const res = await fetch(`${url}/inconnue`);
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
  });
});
