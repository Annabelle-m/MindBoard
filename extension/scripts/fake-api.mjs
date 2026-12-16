// Fausse API conforme à docs/api.md pour /health, /auth/* (dont reset-password), /me (GET, PATCH, DELETE), /me/recovery-code, /me/llm-keys, /cards, /categories, /preferences, /recommendations, POST et GET /generations.
// Génération : réponse factice après 800 ms, avec une section piégée (HTML et liens dangereux) ; 503 si le contenu d'une carte source contient « LLM indisponible ».
// Sert aux tests sans PostgreSQL ; la vraie API (api/) reste la référence. Validation volontairement réduite.
// Données en mémoire, perdues à l'arrêt. Aucun vrai JWT : le jeton est « factice-<id> ».
// Usage : npm run fake-api   (écoute http://localhost:3000)
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

/** Rappel ajouté au titre, comme la vraie API : « (concis, niveau expert) ». */
function textOptions({ level, length }) {
  const options = [{ short: 'concis', detailed: 'détaillé' }[length], level && `niveau ${{ beginner: 'débutant', experienced: 'expérimenté', expert: 'expert' }[level]}`].filter(Boolean);
  return options.length ? ` (${options.join(', ')})` : '';
}

export function createFakeApi() {
  const users = [];
  const cards = [];
  const categories = [];
  const generations = [];
  let lastGeneration = 0; // jamais réutilisé, même après une suppression
  const progress = new Map(); // identifiant du cours → { read, viewed }
  const exercises = [];
  /** Moitié part lue, moitié exercices auxquels on a répondu. */
  const courseProgress = (id) => {
    const own = exercises.filter((e) => e.generation_id === id);
    return Math.floor((progress.get(id).read + (own.length ? (100 * own.filter((e) => e.attempt).length) / own.length : 0)) / 2);
  };
  const preferences = [];
  const recommendations = [];
  const languages = new Map();
  let nextId = 1; // jamais réutilisé après une suppression, comme dans PostgreSQL
  const blocked = ['linkedin.com', 'facebook.com'];
  const KINDS = ['article', 'documentation', 'video', 'post'];
  // Code de récupération (A-11) : gardé en clair ici, haché par la vraie API. Comparé sans casse, espaces ni tirets.
  const plainCode = (code) => String(code ?? '').replace(/[\s-]/g, '').toUpperCase();
  let llmKeyId = 0;
  let codeCounter = 0;
  const newCode = () => `TEST-CODE-${String(++codeCounter).padStart(4, '0')}-ABCD`;
  const error = (status, code, message, details) => [status, { error: { code, message, ...(details && { details }) } }];

  /** Comme la vraie API : sans position, la première place libre, 4 par ligne (cartes CA-16). */
  function freePlace(userId) {
    for (let n = 0; ; n++) {
      const [x, y] = [(n % 4) * 264, Math.floor(n / 4) * 240];
      if (!cards.some((c) => c.user_id === userId && Math.abs(c.pos_x - x) < 250 && Math.abs(c.pos_y - y) < 226)) return { pos_x: x, pos_y: y };
    }
  }

  function route(method, path, headers, body, query = '') {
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
        created_at: new Date().toISOString(), has_recovery_code: true,
      };
      const recovery_code = newCode();
      users.push({ ...user, password: body.password, recovery_code });
      return [201, { user, recovery_code }];
    }

    if (method === 'POST' && path === '/auth/reset-password') {
      if (typeof body?.new_password !== 'string' || body.new_password.length < 8 || body.new_password.length > 128)
        return error(400, 'VALIDATION_ERROR', 'Requête invalide.', [{ field: 'new_password', issue: 'too_small' }]);
      const found = users.find((u) => u.email === String(body?.email ?? '').toLowerCase());
      if (!found?.recovery_code || plainCode(found.recovery_code) !== plainCode(body?.recovery_code))
        return error(401, 'INVALID_RECOVERY_CODE', 'Email ou code de récupération incorrect.');
      found.password = body.new_password;
      found.recovery_code = newCode();
      return [200, { recovery_code: found.recovery_code }];
    }

    if (method === 'POST' && path === '/auth/login') {
      const found = users.find((u) => u.email === String(body?.email ?? '').toLowerCase() && u.password === body?.password);
      if (!found) return error(401, 'UNAUTHORIZED', 'Identifiants incorrects.');
      const { password, recovery_code, ...user } = found;
      return [200, { token: `factice-${user.id}`, expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(), user }];
    }

    const id = Number(/^Bearer factice-(\d+)$/.exec(headers.authorization ?? '')?.[1]);
    const current = users.find((u) => u.id === id);
    if (!current) return error(401, 'UNAUTHORIZED', 'Jeton absent, invalide ou expiré.');
    if (method === 'POST' && path === '/me/recovery-code') {
      if (body?.password !== current.password) return error(403, 'WRONG_PASSWORD', 'Mot de passe actuel incorrect.');
      current.recovery_code = newCode();
      current.has_recovery_code = true;
      return [201, { recovery_code: current.recovery_code }];
    }
    if (method === 'GET' && path === '/me') {
      const { password, recovery_code, ...user } = current;
      return [200, { user }];
    }

    if (method === 'PATCH' && path === '/me') {
      const b = body ?? {};
      const fields = ['first_name', 'last_name', 'email', 'new_password'];
      const details = Object.keys(b).filter((k) => ![...fields, 'current_password'].includes(k)).map((k) => ({ field: k, issue: 'unknown' }));
      for (const k of ['first_name', 'last_name']) {
        if (k in b && (typeof b[k] !== 'string' || b[k].trim().length < 1 || b[k].trim().length > 100)) details.push({ field: k, issue: 'invalid' });
      }
      if ('email' in b && (typeof b.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email) || b.email.length > 254)) details.push({ field: 'email', issue: 'invalid' });
      if ('new_password' in b && (typeof b.new_password !== 'string' || b.new_password.length < 8 || b.new_password.length > 128)) details.push({ field: 'new_password', issue: 'invalid' });
      if (('email' in b || 'new_password' in b) && typeof b.current_password !== 'string') details.push({ field: 'current_password', issue: 'required' });
      if (!fields.some((k) => k in b)) details.push({ field: 'body', issue: 'required' });
      if (details.length) return error(400, 'VALIDATION_ERROR', 'Requête invalide.', details);
      if ('current_password' in b && b.current_password !== current.password) return error(403, 'WRONG_PASSWORD', 'Mot de passe actuel incorrect.');
      const email = 'email' in b ? b.email.toLowerCase() : current.email;
      if (users.some((u) => u !== current && u.email === email)) return error(409, 'EMAIL_TAKEN', 'Un compte existe déjà avec cet email.');
      if ('first_name' in b) current.first_name = b.first_name.trim();
      if ('last_name' in b) current.last_name = b.last_name.trim();
      current.email = email;
      if ('new_password' in b) current.password = b.new_password;
      const { password, recovery_code, ...user } = current;
      return [200, { user }];
    }

    if (method === 'DELETE' && path === '/me') {
      if (typeof body?.password !== 'string' || body.password.length < 1) return error(400, 'VALIDATION_ERROR', 'Requête invalide.', [{ field: 'password', issue: 'required' }]);
      if (body.password !== current.password) return error(403, 'WRONG_PASSWORD', 'Mot de passe actuel incorrect.');
      // Comme PostgreSQL (ON DELETE CASCADE) : le compte part avec toutes ses données
      for (const list of [cards, categories, generations, preferences, recommendations]) {
        for (let i = list.length - 1; i >= 0; i--) if (list[i].user_id === current.id) list.splice(i, 1);
      }
      users.splice(users.indexOf(current), 1);
      return [204, null];
    }

    // Clés LLM : gardées en clair en mémoire (fausse API seulement) ; jamais renvoyées, comme dans la vraie API.
    if (path === '/me/llm-keys' || path.startsWith('/me/llm-keys/')) {
      current.llmKeys ??= [];
      const shown = (k) => ({ id: k.id, base_url: k.base_url, model: k.model, key_last4: k.api_key.slice(-4), active: k.active, updated_at: k.updated_at });
      if (method === 'GET') return [200, { llm_keys: current.llmKeys.map(shown) }];
      if (method === 'POST') {
        const details = [];
        if (typeof body?.base_url !== 'string' || !/^https:\/\/[\w.~:/%-]+$/.test(body.base_url) || body.base_url.length > 500)
          details.push({ field: 'base_url', issue: 'invalid' });
        if (typeof body?.model !== 'string' || !body.model.trim() || body.model.length > 200) details.push({ field: 'model', issue: 'invalid' });
        if (typeof body?.api_key !== 'string' || !/^[!-~]{8,500}$/.test(body.api_key)) details.push({ field: 'api_key', issue: 'invalid' });
        if (details.length) return error(400, 'VALIDATION_ERROR', 'Requête invalide.', details);
        if (current.llmKeys.length >= 5) return error(409, 'TOO_MANY_KEYS', 'Vous avez déjà 5 clés : supprimez-en une.');
        for (const k of current.llmKeys) k.active = false;
        const key = { id: (llmKeyId += 1), base_url: body.base_url.replace(/\/+$/, ''), model: body.model.trim(), api_key: body.api_key, active: true, updated_at: new Date().toISOString() };
        current.llmKeys.push(key);
        return [201, { llm_key: shown(key) }];
      }
      const key = current.llmKeys.find((k) => k.id === Number(path.split('/')[3]));
      if (!key) return error(404, 'NOT_FOUND', 'Clé LLM introuvable.');
      if (method === 'PATCH') {
        if (body.active) for (const k of current.llmKeys) k.active = false;
        key.active = body.active;
        return [200, { llm_key: shown(key) }];
      }
      current.llmKeys.splice(current.llmKeys.indexOf(key), 1);
      return [204, null];
    }

    if (method === 'GET' && path === '/categories') {
      const own = categories.filter((c) => c.user_id === current.id).sort((a, b) => a.name.localeCompare(b.name));
      return [200, { categories: own.map(({ user_id, ...c }) => ({ ...c, card_count: cards.filter((k) => k.category_id === c.id).length })) }];
    }
    if (method === 'POST' && path === '/categories') {
      const name = typeof body?.name === 'string' ? body.name.trim() : '';
      if (!name || name.length > 50) return error(400, 'VALIDATION_ERROR', 'Requête invalide.', [{ field: 'name', issue: 'too_small' }]);
      if (categories.some((c) => c.user_id === current.id && c.name.toLowerCase() === name.toLowerCase()))
        return error(409, 'CATEGORY_EXISTS', 'Cette catégorie existe déjà.');
      const category = { id: nextId++, user_id: current.id, name, color: (body.color ?? '#6b7280').toLowerCase(), created_at: new Date().toISOString() };
      categories.push(category);
      const { user_id, ...out } = category;
      return [201, { category: { ...out, card_count: 0 } }];
    }

    if (method === 'POST' && path === '/cards') {
      let url;
      try { url = new URL(body?.url); } catch { url = null; }
      const details = [];
      if (!url || !['http:', 'https:'].includes(url.protocol)) details.push({ field: 'url', issue: 'invalid_format' });
      if (typeof body?.title !== 'string' || !body.title.trim() || body.title.length > 300) details.push({ field: 'title', issue: 'too_small' });
      if (!KINDS.includes(body?.kind)) details.push({ field: 'kind', issue: 'invalid_value' });
      if (typeof body?.content !== 'string' || !body.content) details.push({ field: 'content', issue: 'too_small' });
      if (details.length) return error(400, 'VALIDATION_ERROR', 'Requête invalide.', details);
      if (body.content.length > 100_000) return error(413, 'PAYLOAD_TOO_LARGE', 'Le contenu de la page dépasse 100 000 caractères.');
      url.hash = '';
      const domain = url.hostname.toLowerCase();
      if (blocked.some((b) => domain === b || domain.endsWith(`.${b}`)))
        return error(422, 'DOMAIN_BLOCKED', 'Ce site n’autorise pas la réutilisation de son contenu.');
      const categoryId = body.category_id ?? null;
      if (categoryId !== null && !categories.some((c) => c.id === categoryId && c.user_id === current.id))
        return error(404, 'NOT_FOUND', 'Ressource introuvable.');
      const existing = cards.find((c) => c.user_id === current.id && c.url === url.href);
      if (existing) return error(409, 'CARD_EXISTS', 'Cette page est déjà enregistrée.', { card_id: existing.id });
      const card = {
        id: nextId++, user_id: current.id, url: url.href, domain, title: body.title, kind: body.kind,
        category_id: categoryId, ...(body.pos_x === undefined && body.pos_y === undefined ? freePlace(current.id) : { pos_x: body.pos_x ?? 0, pos_y: body.pos_y ?? 0 }), created_at: new Date().toISOString(), content: body.content,
      };
      cards.push(card);
      const { user_id, ...out } = card;
      return [201, { card: out }];
    }
    const catMatch = /^\/categories\/(\d+)$/.exec(path);
    const category = catMatch && categories.find((c) => c.id === Number(catMatch[1]) && c.user_id === current.id);
    if (catMatch && !category) return error(404, 'NOT_FOUND', 'Ressource introuvable.');
    if (method === 'PATCH' && category) {
      const name = body?.name === undefined ? category.name : String(body.name).trim();
      if (!name || name.length > 50) return error(400, 'VALIDATION_ERROR', 'Requête invalide.', [{ field: 'name', issue: 'too_small' }]);
      if (body?.color !== undefined && !/^#[0-9a-f]{6}$/i.test(body.color))
        return error(400, 'VALIDATION_ERROR', 'Requête invalide.', [{ field: 'color', issue: 'invalid_format' }]);
      if (categories.some((c) => c !== category && c.user_id === current.id && c.name.toLowerCase() === name.toLowerCase()))
        return error(409, 'CATEGORY_EXISTS', 'Cette catégorie existe déjà.');
      category.name = name;
      if (body?.color !== undefined) category.color = body.color.toLowerCase();
      const { user_id, ...out } = category;
      return [200, { category: { ...out, card_count: cards.filter((k) => k.category_id === category.id).length } }];
    }
    if (method === 'DELETE' && category) {
      categories.splice(categories.indexOf(category), 1);
      for (const k of cards) if (k.category_id === category.id) k.category_id = null;
      return [204, null];
    }

    if (method === 'POST' && path === '/generations') {
      const ids = Array.isArray(body?.card_ids) ? body.card_ids : [];
      if (!['summary', 'course'].includes(body?.kind) || ids.length < 1 || ids.length > 10 || new Set(ids).size !== ids.length)
        return error(400, 'VALIDATION_ERROR', 'Requête invalide.', [{ field: 'card_ids', issue: 'invalid_value' }]);
      if (body.level !== undefined && !['beginner', 'experienced', 'expert'].includes(body.level))
        return error(400, 'VALIDATION_ERROR', 'Requête invalide.', [{ field: 'level', issue: 'invalid_value' }]);
      if (body.length !== undefined && (body.kind !== 'summary' || !['short', 'detailed'].includes(body.length)))
        return error(400, 'VALIDATION_ERROR', 'Requête invalide.', [{ field: 'length', issue: 'invalid_value' }]);
      const sources = ids.map((id) => cards.find((c) => c.id === id && c.user_id === current.id));
      if (sources.some((c) => !c)) return error(404, 'NOT_FOUND', 'Ressource introuvable.');
      return new Promise((ok) => setTimeout(() => {
        if (sources.some((c) => c.content.includes('LLM indisponible')))
          return ok(error(503, 'LLM_UNAVAILABLE', 'Aucun service d’IA n’a pu répondre.'));
        const generation = {
          id: ++lastGeneration, user_id: current.id, kind: body.kind, title: `Résumé factice de ${sources[0].title}${textOptions(body)}`,
          provider: 'factice', model: 'factice-1', language: languages.get(current.id) ?? 'fr', created_at: new Date().toISOString(),
          sources: sources.map((c, position) => ({ position, card_id: c.id, url: c.url, title: c.title })),
          sections: [
            { position: 0, title: 'Idée principale', content: 'Texte **factice**.' },
            // Réponse hostile : le Markdown doit être assaini (B-09).
            { position: 1, title: 'Pièges', content: 'Voir la [documentation](https://www.postgresql.org/docs/). <img src="http://localhost:8081/pixel" onerror="document.title=2"> [lien piégé](javascript:document.title=1) <script>document.title="piégé"</script>' },
            ...(body.kind === 'course' && body.level ? ['Mise en situation : un cas', 'Exercices', 'Corrigés'].map((title, i) => ({ position: i + 2, title, content: `Contenu : ${title}.` })) : []),
          ],
        };
        generations.push(generation);
        const { user_id, ...out } = generation;
        ok([201, { generation: out }]);
      }, 800));
    }
    const genDelete = /^\/generations\/(\d+)$/.exec(path);
    if (method === 'DELETE' && genDelete) {
      const index = generations.findIndex((g) => g.id === Number(genDelete[1]) && g.user_id === current.id);
      if (index < 0) return error(404, 'NOT_FOUND', 'Ressource introuvable.');
      generations.splice(index, 1);
      return [204, null];
    }
    const genMatch = /^\/generations\/(\d+)$/.exec(path);
    if (method === 'GET' && genMatch) {
      const generation = generations.find((g) => g.id === Number(genMatch[1]) && g.user_id === current.id);
      if (!generation) return error(404, 'NOT_FOUND', 'Ressource introuvable.');
      const { user_id, ...out } = generation;
      return [200, { generation: out }];
    }
    if (method === 'GET' && path === '/generations') {
      const cardId = Number(new URLSearchParams(query).get('card_id'));
      const own = generations.filter((g) => g.user_id === current.id && (!cardId || g.sources.some((s) => s.card_id === cardId)));
      return [200, { generations: own.reverse().map(({ user_id, sources, sections, ...g }) => g) }];
    }

    if (method === 'GET' && path === '/cards') {
      return [200, { cards: cards.filter((c) => c.user_id === current.id).map(({ user_id, content, ...c }) => c) }];
    }
    // Recommandations : 3 liens du site de test pour un centre d'intérêt jamais renouvelé, une seule fois (un renouvellement par jour).
    const ownPreferences = preferences.filter((p) => p.user_id === current.id);
    const pending = () => ({
      recommendations: recommendations.filter((r) => r.user_id === current.id && r.status === 'pending').map(({ user_id, status, ...r }) => r),
      preferences: ownPreferences.length, due: ownPreferences.some((p) => p.refreshed) ? 0 : ownPreferences.length,
    });
    const shown = ({ id, name, frequency, created_at }) => ({ id, name, frequency, created_at });
    if (path === '/me/language') {
      if (method === 'PUT') {
        if (!['fr', 'en', 'es', 'de', 'it'].includes(body?.language)) return error(400, 'VALIDATION_ERROR', 'Requête invalide.', [{ field: 'language', issue: 'invalid_value' }]);
        languages.set(current.id, body.language);
      }
      return [200, { language: languages.get(current.id) ?? 'fr' }];
    }
    if (method === 'GET' && path === '/preferences') return [200, { preferences: ownPreferences.map(shown).sort((a, b) => a.name.localeCompare(b.name)) }];
    if (method === 'POST' && path === '/preferences') {
      const name = String(body?.name ?? '').trim();
      if (!name || name.length > 80 || !['daily', 'weekly', 'monthly'].includes(body.frequency)) return error(400, 'VALIDATION_ERROR', 'Requête invalide.', [{ field: 'name', issue: 'invalid' }]);
      if (ownPreferences.some((p) => p.name.toLowerCase() === name.toLowerCase())) return error(409, 'PREFERENCE_EXISTS', 'Vous avez déjà ce centre d’intérêt.');
      const preference = { id: nextId++, user_id: current.id, name, frequency: body.frequency, created_at: new Date().toISOString(), refreshed: false };
      preferences.push(preference);
      return [201, { preference: shown(preference) }];
    }
    const preferenceMatch = /^\/preferences\/(\d+)$/.exec(path);
    if (preferenceMatch) {
      const preference = ownPreferences.find((p) => p.id === Number(preferenceMatch[1]));
      if (!preference) return error(404, 'NOT_FOUND', 'Ressource introuvable.');
      if (method === 'PATCH') return [200, { preference: shown(Object.assign(preference, body)) }];
      if (method === 'DELETE') {
        preferences.splice(preferences.indexOf(preference), 1);
        for (const r of recommendations.filter((x) => x.preference_id === preference.id)) recommendations.splice(recommendations.indexOf(r), 1);
        return [204, null];
      }
    }
    if (method === 'GET' && path === '/recommendations') return [200, pending()];
    if (method === 'POST' && path === '/recommendations/refresh') {
      return new Promise((ok) => setTimeout(() => {
        for (const p of ownPreferences.some((x) => x.refreshed) ? [] : ownPreferences.slice(0, 1)) {
          p.refreshed = true;
          ['article', 'video', 'post'].forEach((kind, i) => recommendations.push({
            id: nextId++, user_id: current.id, status: 'pending', preference_id: p.id, subject: p.name, url: `http://localhost:8081/reco/${p.id}-${i + 1}`,
            title: `Proposition ${i + 1} <b>sur</b> ${p.name}`, kind, reason: `Raison ${i + 1}.`, created_at: new Date().toISOString(),
          }));
        }
        ok([200, pending()]);
      }, 600));
    }
    const recommendationMatch = /^\/recommendations\/(\d+)$/.exec(path);
    if (method === 'PATCH' && recommendationMatch) {
      const found = recommendations.find((r) => r.id === Number(recommendationMatch[1]) && r.user_id === current.id);
      if (!found) return error(404, 'NOT_FOUND', 'Ressource introuvable.');
      found.status = body.status;
      return [204, null];
    }

    // Cours : progression, exercices factices (un de chaque sorte) et correction. L'écrit est juste s'il contient « index ».
    if (method === 'GET' && path === '/courses/recent') {
      const own = generations.filter((g) => g.user_id === current.id && progress.has(g.id)).sort((a, b) => progress.get(b.id).viewed - progress.get(a.id).viewed);
      return [200, { courses: own.slice(0, 6).map((g) => ({ id: g.id, title: g.title, language: g.language, progress: courseProgress(g.id), viewed_at: new Date().toISOString(), source: g.sources[0] ?? null })) }];
    }
    const courseMatch = /^\/generations\/(\d+)\/(progress|exercises)$/.exec(path);
    if (courseMatch) {
      const course = generations.find((g) => g.id === Number(courseMatch[1]) && g.user_id === current.id);
      if (!course) return error(404, 'NOT_FOUND', 'Ressource introuvable.');
      if (course.kind !== 'course') return error(409, 'NOT_A_COURSE', 'Un résumé n’a ni progression ni exercices.');
      if (courseMatch[2] === 'progress') {
        progress.set(course.id, { read: Math.max(body.read, progress.get(course.id)?.read ?? 0), viewed: nextId++ });
        return [200, { progress: courseProgress(course.id) }];
      }
      const own = () => exercises.filter((e) => e.generation_id === course.id).map(({ generation_id, user_id, corrects, solution, ...e }) => e);
      if (method === 'GET' || own().length) return [200, { exercises: own() }];
      return new Promise((ok) => setTimeout(() => {
        const base = { generation_id: course.id, user_id: current.id, options: [], multiple: false, language: null, starter: null, setup: null, attempt: null, corrects: [] };
        const list = [
          { kind: 'choice', question: 'Que fait un **index** ? <img src="http://localhost:8081/pixel" onerror="document.title=1">', options: ['Il accélère', 'Il efface', 'Il trie'], multiple: true, corrects: [0, 2], solution: 'Il accélère en triant.' },
          { kind: 'text', question: 'Expliquez.', solution: 'Une structure triée.' },
          { kind: 'code', question: 'Listez les clients.', language: 'sql', starter: '-- votre requête', setup: "CREATE TABLE clients(id INTEGER, nom TEXT); INSERT INTO clients VALUES (1, 'Ana'), (2, 'Tom');", solution: '```sql\nSELECT * FROM clients;\n```' },
          { kind: 'code', question: 'Affichez 3.', language: 'javascript', starter: '', solution: 'console.log(3)' },
        ];
        list.forEach((e, position) => exercises.push({ ...base, id: nextId++, position, ...e }));
        ok([201, { exercises: own() }]);
      }, 500));
    }
    const attemptMatch = /^\/exercises\/(\d+)\/attempts$/.exec(path);
    if (method === 'POST' && attemptMatch) {
      const exercise = exercises.find((e) => e.id === Number(attemptMatch[1]) && e.user_id === current.id);
      if (!exercise) return error(404, 'NOT_FOUND', 'Ressource introuvable.');
      const selected = body.selected ?? [];
      if (exercise.kind === 'choice' ? !selected.length : !body.answer?.trim()) return error(400, 'VALIDATION_ERROR', 'Requête invalide.', [{ field: 'answer', issue: 'invalid' }]);
      if (body.answer?.includes('LLM indisponible')) return error(503, 'LLM_UNAVAILABLE', 'Aucun service d’IA n’a pu répondre.');
      const good = exercise.kind === 'choice' ? selected.join() === exercise.corrects.join() : /index|Ana|3/.test(`${body.answer} ${body.output ?? ''}`);
      exercise.attempt = { answer: body.answer ?? selected.join(), selected, verdict: good ? 'correct' : selected.some((x) => exercise.corrects.includes(x)) ? 'partial' : 'incorrect', feedback: `Correction **factice**.${body.output ? ` Résultat reçu : ${body.output.split('\n').length} lignes.` : ''}`, solution: exercise.solution, correct_options: exercise.corrects, created_at: new Date().toISOString() };
      return [201, { attempt: exercise.attempt }];
    }

    const contentMatch = /^\/cards\/(\d+)\/content$/.exec(path);
    if (method === 'PUT' && contentMatch) {
      const target = cards.find((c) => c.id === Number(contentMatch[1]) && c.user_id === current.id);
      if (!target) return error(404, 'NOT_FOUND', 'Ressource introuvable.');
      if (typeof body?.content !== 'string' || !body.content) return error(400, 'VALIDATION_ERROR', 'Requête invalide.', [{ field: 'content', issue: 'invalid' }]);
      target.content = body.content;
      return [204, null];
    }
    const cardMatch = /^\/cards\/(\d+)$/.exec(path);
    const card = cardMatch && cards.find((c) => c.id === Number(cardMatch[1]) && c.user_id === current.id);
    if (cardMatch && !card) return error(404, 'NOT_FOUND', 'Ressource introuvable.');
    if (method === 'GET' && card) {
      const { user_id, ...out } = card;
      return [200, { card: out }];
    }
    if (method === 'PATCH' && card) {
      const allowed = ['title', 'kind', 'category_id', 'pos_x', 'pos_y'];
      const keys = Object.keys(body ?? {});
      const bad = keys.filter((k) => !allowed.includes(k)).map((field) => ({ field, issue: 'unknown' }));
      for (const k of ['pos_x', 'pos_y']) {
        if (k in body && !(Number.isInteger(body[k]) && body[k] >= 0 && body[k] <= 100_000)) bad.push({ field: k, issue: 'too_big' });
      }
      if (!keys.length || bad.length) return error(400, 'VALIDATION_ERROR', 'Requête invalide.', bad);
      if (body.category_id != null && !categories.some((c) => c.id === body.category_id && c.user_id === current.id))
        return error(404, 'NOT_FOUND', 'Ressource introuvable.');
      for (const k of keys) card[k] = body[k];
      const { user_id, content, ...out } = card;
      return [200, { card: out }];
    }
    if (method === 'DELETE' && card) {
      cards.splice(cards.indexOf(card), 1);
      return [204, null];
    }
    return error(404, 'NOT_FOUND', 'Route inconnue.');
  }

  return createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    let body;
    try { body = raw ? JSON.parse(raw) : undefined; } catch { body = undefined; }
    const url = new URL(req.url, 'http://x');
    const [status, payload] = await route(req.method, url.pathname, req.headers, body, url.search);
    if (status === 204) return res.writeHead(204).end();
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(payload));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  createFakeApi().listen(3000, '127.0.0.1', () => console.log('Fausse API sur http://localhost:3000'));
}
