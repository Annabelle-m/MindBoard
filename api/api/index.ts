// Point d'entrée de Vercel : une seule fonction reçoit toutes les routes (vercel.json) et les confie à Fastify.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createRuntime } from '../src/runtime.ts';

const { app } = createRuntime();
await app.ready();

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  app.server.emit('request', req, res);
}
