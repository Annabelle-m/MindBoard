#!/usr/bin/env node
// Crée des utilisateurs fictifs, avec catégories et articles, pour essayer l'espace admin (B-14).
// Passe par l'API, comme l'extension : l'API doit tourner (cd api && npm start).
// Usage, depuis la racine du dépôt : node scripts/demo-users.mjs
// Relançable : un compte qui existe déjà est réutilisé, un article déjà enregistré est ignoré.
// Tous les comptes ont le mot de passe « demo-mindboard » (données fictives, aucun secret).
import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');
const API = process.env.API_URL ?? `http://localhost:${process.env.API_PORT ?? 3000}`;
const PASSWORD = 'demo-mindboard';

const TOPICS = {
  'Bases de données': ['#3366cc', [
    ['https://www.postgresql.org/docs/current/tutorial-transactions.html', 'Les transactions dans PostgreSQL', 'documentation'],
    ['https://use-the-index-luke.com/fr', 'Indexation SQL expliquée aux développeurs', 'article'],
    ['https://www.youtube.com/watch?v=demo-normalisation', 'La normalisation en 10 minutes', 'video'],
  ]],
  'Intelligence artificielle': ['#cf4a04', [
    ['https://huggingface.co/blog/demo-rag', 'Comprendre le RAG', 'article'],
    ['https://www.youtube.com/watch?v=demo-transformers', 'Les transformers sans maths', 'video'],
    ['https://x.com/demo/status/1', 'Fil sur les petits modèles locaux', 'post'],
  ]],
  'Développement web': ['#166b39', [
    ['https://developer.mozilla.org/fr/docs/Mozilla/Add-ons/WebExtensions', 'Créer une WebExtension', 'documentation'],
    ['https://web.dev/articles/demo-performance', 'Mesurer les performances d’une page', 'article'],
    ['https://fastify.dev/docs/latest/', 'Documentation de Fastify', 'documentation'],
  ]],
  Sécurité: ['#b03a33', [
    ['https://owasp.org/www-project-top-ten/', 'OWASP Top 10', 'documentation'],
    ['https://www.youtube.com/watch?v=demo-argon2', 'Pourquoi argon2 pour les mots de passe', 'video'],
  ]],
};

// [prénom, nom, catégories suivies, nombre d'articles par catégorie]
const PEOPLE = [
  ['Camille', 'Bernard', ['Bases de données', 'Sécurité'], 3],
  ['Lucas', 'Moreau', ['Intelligence artificielle'], 3],
  ['Inès', 'Lefèvre', ['Développement web', 'Intelligence artificielle', 'Bases de données'], 2],
  ['Hugo', 'Garcia', ['Sécurité'], 1],
  ['Léa', 'Roux', ['Développement web'], 3],
  ['Nathan', 'Fournier', [], 0], // inscrit mais jamais actif
  ['Chloé', 'Girard', ['Bases de données', 'Développement web', 'Sécurité', 'Intelligence artificielle'], 3],
  ['Mehdi', 'Bonnet', ['Intelligence artificielle'], 1],
];

async function call(method, path, body, token) {
  const headers = { Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, { method, headers, body: body && JSON.stringify(body) });
  return { status: res.status, data: res.status === 204 ? null : await res.json().catch(() => null) };
}

const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

try {
  await fetch(`${API}/health`);
} catch {
  console.error(`API injoignable sur ${API} : lancer d'abord « cd api && npm start ».`);
  process.exit(1);
}

let cardsCreated = 0;
for (const [first, last, topics, perTopic] of PEOPLE) {
  const email = `${slug(first)}.${slug(last)}@demo.mindboard.fr`;
  const reg = await call('POST', '/auth/register', { first_name: first, last_name: last, email, password: PASSWORD });
  if (reg.status !== 201 && reg.status !== 409) throw new Error(`inscription de ${email} : ${reg.status} ${reg.data?.error?.message ?? ''}`);
  const login = await call('POST', '/auth/login', { email, password: PASSWORD });
  if (login.status !== 200) throw new Error(`connexion de ${email} impossible (${login.status}) : son mot de passe a changé ?`);
  const { token } = login.data;

  const existing = (await call('GET', '/categories', null, token)).data?.categories ?? [];
  for (const [t, topic] of topics.entries()) {
    const [color, articles] = TOPICS[topic];
    let category = existing.find((c) => c.name === topic);
    if (!category) category = (await call('POST', '/categories', { name: topic, color }, token)).data.category;
    for (const [i, [url, title, kind]] of articles.slice(0, perTopic).entries()) {
      const res = await call('POST', '/cards', {
        url, title, kind, category_id: category.id,
        content: `${title}. Contenu fictif créé par scripts/demo-users.mjs pour la démonstration de MindBoard.`,
        pos_x: 40 + i * 280, pos_y: 40 + t * 220,
      }, token);
      if (res.status === 201) cardsCreated++;
      else if (res.status !== 409) throw new Error(`article ${url} pour ${email} : ${res.status} ${res.data?.error?.message ?? ''}`);
    }
  }
  console.log(`✓ ${first} ${last} <${email}>`);
}
console.log(`\n${PEOPLE.length} utilisateurs prêts, ${cardsCreated} articles ajoutés. Mot de passe de chacun : ${PASSWORD}`);
