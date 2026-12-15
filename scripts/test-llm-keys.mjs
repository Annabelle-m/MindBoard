#!/usr/bin/env node
// Vérifie les clés LLM du .env (E-03) : une courte demande à chaque fournisseur configuré.
// Usage, depuis la racine du dépôt : node scripts/test-llm-keys.mjs
// N'affiche jamais les clés. Node 20 ou plus (fetch et process.loadEnvFile intégrés).
import { existsSync } from 'node:fs';

if (!existsSync('.env')) {
  console.error('Fichier .env introuvable : lancer depuis la racine du dépôt après « cp .env.example .env ».');
  process.exit(1);
}
process.loadEnvFile('.env');

const providers = ['GEMINI', 'OPENROUTER', 'GROQ'].map((name) => ({
  name: name.toLowerCase(),
  baseUrl: process.env[`${name}_BASE_URL`],
  model: process.env[`${name}_MODEL`],
  key: process.env[`${name}_API_KEY`],
  // Même option que l'API (api/src/config.ts)
  extra: name === 'OPENROUTER' ? { reasoning: { enabled: false } } : {},
}));

const prompt = [
  { role: 'system', content: 'Réponds uniquement avec un objet JSON de la forme {"title": string, "sections": [{"title": string, "content": string}]}.' },
  { role: 'user', content: 'Fais un résumé en deux sections de ce texte : « PostgreSQL est un système de gestion de bases de données relationnelles open source. Les transactions garantissent que plusieurs écritures réussissent ou échouent ensemble. »' },
];

function respectsFormat(text) {
  try {
    const data = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
    return typeof data.title === 'string' && data.title.trim() !== ''
      && Array.isArray(data.sections) && data.sections.length > 0
      && data.sections.every((s) => typeof s.title === 'string' && s.title.trim() !== ''
        && typeof s.content === 'string' && s.content.trim() !== '');
  } catch {
    return false;
  }
}

let failures = 0;
for (const p of providers) {
  if (!p.key) {
    console.log(`- ${p.name.padEnd(10)} ignoré (pas de clé dans .env)`);
    continue;
  }
  const start = Date.now();
  try {
    const res = await fetch(`${p.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.key}` },
      body: JSON.stringify({ model: p.model, messages: prompt, temperature: 0.3, response_format: { type: 'json_object' }, ...p.extra }),
      signal: AbortSignal.timeout(30_000),
    });
    const seconds = ((Date.now() - start) / 1000).toFixed(1);
    if (!res.ok) {
      failures++;
      console.log(`✗ ${p.name.padEnd(10)} HTTP ${res.status} en ${seconds} s (${p.model})`);
      continue;
    }
    const body = await res.json();
    const text = body.choices?.[0]?.message?.content ?? '';
    const ok = respectsFormat(text);
    if (!ok) failures++;
    console.log(`${ok ? '✓' : '✗'} ${p.name.padEnd(10)} ${seconds} s, modèle ${body.model ?? p.model}, format D-06 ${ok ? 'respecté' : 'NON respecté'}`);
  } catch (err) {
    failures++;
    console.log(`✗ ${p.name.padEnd(10)} ${err.name === 'TimeoutError' ? 'délai de 30 s dépassé' : err.message}`);
  }
}
process.exit(failures > 0 ? 1 : 0);
