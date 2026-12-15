import { beforeAll } from 'vitest';
import { resetTestDatabase } from './db.ts';

// Exécuté avant chaque fichier de tests (CA-8)
beforeAll(async () => {
  await resetTestDatabase();
});
