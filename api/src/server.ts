import { createRuntime } from './runtime.ts';

function start() {
  try {
    return createRuntime();
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}

const { config, pool, app } = start();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await app.close();
    await pool.end();
  });
}

// 127.0.0.1 par défaut (cette machine seulement) ; API_HOST=0.0.0.0 chez un hébergeur qui lance ce serveur
await app.listen({ host: config.host, port: config.port });
