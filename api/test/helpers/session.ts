import type { buildApp } from '../../src/app.ts';

type App = ReturnType<typeof buildApp>;
type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT';

/** Inscrit et connecte un utilisateur. `request` envoie ses requêtes avec son jeton. */
export async function createSession(app: App, name: string) {
  const credentials = { email: `${name}@exemple.fr`, password: 'mot-de-passe' };
  await app.inject({
    method: 'POST', url: '/auth/register', payload: { first_name: name, last_name: 'Test', ...credentials },
  });
  const login = await app.inject({ method: 'POST', url: '/auth/login', payload: credentials });
  const { token, user } = login.json();
  const headers = { authorization: `Bearer ${token}` };
  return {
    id: user.id as number,
    headers,
    request: (method: Method, url: string, payload?: object) =>
      app.inject({ method, url, payload, headers }),
  };
}

export type Session = Awaited<ReturnType<typeof createSession>>;
