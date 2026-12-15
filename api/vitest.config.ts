import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/helpers/setup.ts'],
    // Les fichiers partagent une seule base de test : ils s'exécutent l'un après l'autre
    fileParallelism: false,
  },
});
