// Fausse API conforme à docs/api.md pour /health et /auth/* (réponses factices tant que A-02 n'est pas prête).
// Données en mémoire, perdues à l'arrêt. Aucun vrai JWT : le jeton est « factice-<id> ».
// Usage : npm run fake-api   (écoute http://localhost:3000)
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

export function createFakeApi() {
  const users = [];
  const error = (status, code, message, details) => [status, { error: { code, message, ...(details && { details }) } }];

  function route(method, path, headers, body) {
    if (method === 'GET' && path === '/health') return [200, { status: 'ok' }];

    if (method === 'POST' && path === '/auth/register') {
      const details = [];
      const allowed = ['first_name', 'last_name', 'email', 'password'];
      for (const k of Object.keys(body ?? {})) if (!allowed.includes(k)) details.push({ field: k, issue: 'unknown' });
      for (const k of ['first_name', 'last_name']) {
        const v = typeof body?.[k] === 'string' ? body[k].trim() : '';
        if (v.length < 1 || v.length > 100) details.push({ field: k, issue: 'invalid' });
      }
      if (typeof body?.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email) || body.email.length > 254)
        details.push({ field: 'email', issue: 'invalid' });
      if (typeof body?.password !== 'string' || body.password.length < 8 || body.password.length > 128)
        details.push({ field: 'password', issue: 'invalid' });
      if (details.length) return error(400, 'VALIDATION_ERROR', 'Requête invalide.', details);
      const email = body.email.toLowerCase();
      if (users.some((u) => u.email === email)) return error(409, 'EMAIL_TAKEN', 'Un compte existe déjà avec cet email.');
      const user = {
        id: users.length + 1, first_name: body.first_name.trim(), last_name: body.last_name.trim(), email,
        created_at: new Date().toISOString(),
      };
      users.push({ ...user, password: body.password });
      return [201, { user }];
    }

    if (method === 'POST' && path === '/auth/login') {
      const found = users.find((u) => u.email === String(body?.email ?? '').toLowerCase() && u.password === body?.password);
      if (!found) return error(401, 'UNAUTHORIZED', 'Identifiants incorrects.');
      const { password, ...user } = found;
      return [200, { token: `factice-${user.id}`, expires_at: new Date(Date.now() + 2 * 3600_000).toISOString(), user }];
    }

    const id = Number(/^Bearer factice-(\d+)$/.exec(headers.authorization ?? '')?.[1]);
    const current = users.find((u) => u.id === id);
    if (!current) return error(401, 'UNAUTHORIZED', 'Jeton absent, invalide ou expiré.');
    if (method === 'GET' && path === '/me') {
      const { password, ...user } = current;
      return [200, { user }];
    }
    return error(404, 'NOT_FOUND', 'Route inconnue.');
  }

  return createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    let body;
    try { body = raw ? JSON.parse(raw) : undefined; } catch { body = undefined; }
    const [status, payload] = route(req.method, new URL(req.url, 'http://x').pathname, req.headers, body);
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(payload));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  createFakeApi().listen(3000, '127.0.0.1', () => console.log('Fausse API sur http://localhost:3000'));
}
