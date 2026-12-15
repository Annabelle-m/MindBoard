import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.ts';

const valid = { POSTGRES_DB: 'mindboard', API_DB_USER: 'veille_api', API_DB_PASSWORD: 'un-mot-de-passe' };

describe('CA-1 : configuration validée au démarrage', () => {
  it('accepte une configuration complète et applique les valeurs par défaut', () => {
    expect(loadConfig(valid)).toEqual({
      port: 3000,
      database: {
        host: '127.0.0.1', port: 5432, database: 'mindboard', user: 'veille_api', password: 'un-mot-de-passe',
      },
    });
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
