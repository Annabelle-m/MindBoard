import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.ts';

const masterKey = Buffer.alloc(32, 7);
const valid = {
  POSTGRES_DB: 'mindboard', API_DB_USER: 'veille_api', API_DB_PASSWORD: 'un-mot-de-passe', JWT_SECRET: 'x'.repeat(32),
  LLM_KEY_ENCRYPTION_KEY: masterKey.toString('base64'),
};

describe('CA-1 : configuration validée au démarrage', () => {
  it('accepte une configuration complète et applique les valeurs par défaut', () => {
    expect(loadConfig(valid)).toEqual({
      host: '127.0.0.1',
      port: 3000,
      jwtSecret: 'x'.repeat(32),
      llmEncryptionKey: masterKey,
      limits: { maxUsers: 50, dailyGenerations: 10 }, // B-15
      llmProviders: [],
      database: {
        host: '127.0.0.1', port: 5432, database: 'mindboard', user: 'veille_api', password: 'un-mot-de-passe',
      },
    });
  });

  it('Hébergeur : PORT est prioritaire sur API_PORT et API_HOST choisit l\'adresse d\'écoute', () => {
    const config = loadConfig({ ...valid, API_PORT: '3000', PORT: '10000', API_HOST: '0.0.0.0' });
    expect(config).toMatchObject({ host: '0.0.0.0', port: 10000 });
  });

  it('Limites (B-15) : modifiables par variable, jamais nulles', () => {
    expect(loadConfig({ ...valid, MAX_USERS: '3', MAX_DAILY_GENERATIONS: '4' }).limits).toEqual({ maxUsers: 3, dailyGenerations: 4 });
    expect(() => loadConfig({ ...valid, MAX_USERS: '0' })).toThrow('MAX_USERS');
  });

  it('SSL : POSTGRES_SSL_CA active le SSL vérifié avec ce certificat', () => {
    const caPath = fileURLToPath(import.meta.url);
    const { database } = loadConfig({ ...valid, POSTGRES_SSL_CA: caPath });
    expect(database.ssl).toEqual({ ca: readFileSync(caPath, 'utf8'), rejectUnauthorized: true });
    expect(loadConfig({ ...valid, POSTGRES_SSL_CA: '' }).database).not.toHaveProperty('ssl');
  });

  it('CA-11 (Neon) : POSTGRES_SSL_CA=system active le SSL vérifié avec les autorités fournies par Node', () => {
    expect(loadConfig({ ...valid, POSTGRES_SSL_CA: 'system' }).database.ssl).toEqual({ rejectUnauthorized: true });
  });

  it('SSL : refuse un POSTGRES_SSL_CA illisible sans afficher le chemin', () => {
    expect(() => loadConfig({ ...valid, POSTGRES_SSL_CA: '/introuvable/ca.crt' }))
      .toThrow(/^(?![^]*introuvable)[^]*POSTGRES_SSL_CA/);
  });

  it('nomme toutes les variables manquantes ou vides', () => {
    expect(() => loadConfig({ ...valid, POSTGRES_DB: undefined, API_DB_PASSWORD: '' }))
      .toThrow(/(?=[^]*POSTGRES_DB)(?=[^]*API_DB_PASSWORD)/);
  });

  it.each(['abc', '0', '70000', '3000.5'])('refuse le port « %s » sans afficher sa valeur', (port) => {
    let message = '';
    try {
      loadConfig({ ...valid, API_PORT: port });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('API_PORT');
    expect(message).not.toContain(port);
  });

  it.each([undefined, 'change-me', 'x'.repeat(31)])('auth CA-13 : refuse JWT_SECRET = %s', (secret) => {
    expect(() => loadConfig({ ...valid, JWT_SECRET: secret })).toThrow(/JWT_SECRET/);
  });

  it.each([undefined, 'change-me', 'x'.repeat(32), Buffer.alloc(16).toString('base64'), Buffer.alloc(33).toString('base64')])(
    'cle-api CA-12 : refuse LLM_KEY_ENCRYPTION_KEY = %s', (key) => {
      expect(() => loadConfig({ ...valid, LLM_KEY_ENCRYPTION_KEY: key })).toThrow(/LLM_KEY_ENCRYPTION_KEY/);
    });

  it('A-05 : fournisseurs LLM dans l’ordre du relais, ignorés sans clé', () => {
    const { llmProviders } = loadConfig({
      ...valid,
      GEMINI_API_KEY: 'cle-g', GEMINI_BASE_URL: 'https://gemini.exemple/v1', GEMINI_MODEL: 'modele-g',
      OPENROUTER_API_KEY: '', OPENROUTER_BASE_URL: 'https://openrouter.exemple/v1', OPENROUTER_MODEL: 'modele-o',
      GROQ_API_KEY: 'cle-q', GROQ_BASE_URL: 'https://groq.exemple/v1', GROQ_MODEL: 'modele-q',
    });
    expect(llmProviders).toEqual([
      { name: 'gemini', baseUrl: 'https://gemini.exemple/v1', model: 'modele-g', apiKey: 'cle-g', contentBudget: 40_000 },
      { name: 'groq', baseUrl: 'https://groq.exemple/v1', model: 'modele-q', apiKey: 'cle-q', contentBudget: 20_000 },
    ]);
  });

  it('A-05 : avec les trois clés, l’ordre est Gemini, OpenRouter, Groq', () => {
    const keys = Object.fromEntries(['GROQ', 'GEMINI', 'OPENROUTER'].flatMap((name) => [
      [`${name}_API_KEY`, 'cle'], [`${name}_BASE_URL`, 'https://llm.exemple/v1'], [`${name}_MODEL`, 'modele'],
    ]));
    const { llmProviders } = loadConfig({ ...valid, ...keys });
    expect(llmProviders.map((provider) => provider.name)).toEqual(['gemini', 'openrouter', 'groq']);
    // Sans réflexion préalable : les modèles gratuits d'OpenRouter dépassent sinon les 30 secondes
    expect(llmProviders.map((provider) => provider.extraBody)).toEqual([undefined, { reasoning: { enabled: false } }, undefined]);
  });

  it('A-05 : une clé sans adresse ni modèle est refusée', () => {
    expect(() => loadConfig({ ...valid, GROQ_API_KEY: 'cle-secrete', GROQ_BASE_URL: 'pas-une-url' }))
      .toThrow(/^(?!.*cle-secrete)(?=.*GROQ_BASE_URL)(?=.*GROQ_MODEL)/);
  });

  it('arrête le processus avec un code non nul', () => {
    const result = spawnSync(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: { ...process.env, API_DB_PASSWORD: '' },
      encoding: 'utf8',
      timeout: 15_000,
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('API_DB_PASSWORD');
  });
});
