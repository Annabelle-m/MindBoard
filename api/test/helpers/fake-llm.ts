import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { LlmProvider } from '../../src/llm.ts';

type FixedReply = { status: number; location?: string } | { text: string } | 'no-answer';
/** Réponse d'un faux fournisseur : statut d'erreur, texte du message, absence de réponse, ou fonction exécutée à l'appel. */
export type Reply = FixedReply | (() => Promise<FixedReply>);
type Name = LlmProvider['name'];

export interface ReceivedRequest {
  provider: Name;
  path: string;
  authorization: string | undefined;
  body: { model: string; messages: { role: string; content: string }[]; response_format?: unknown };
}

/** Démarre un faux serveur LLM local au format d'OpenAI. Chaque fournisseur a son chemin : /groq, /openrouter… */
export async function startFakeLlm() {
  const requests: ReceivedRequest[] = [];
  const replies: Partial<Record<Name, Reply>> = {};

  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const [, provider, ...path] = req.url!.split('/') as [string, Name, ...string[]];
    requests.push({ provider, path: path.join('/'), authorization: req.headers.authorization, body: JSON.parse(raw) });

    const configured = replies[provider] ?? { status: 500 };
    const reply = typeof configured === 'function' ? await configured() : configured;
    if (reply === 'no-answer') return;
    res.setHeader('content-type', 'application/json');
    if ('status' in reply) {
      res.statusCode = reply.status;
      if (reply.location) res.setHeader('location', reply.location);
      res.end(JSON.stringify({ error: { message: 'erreur simulée' } }));
    } else {
      res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: reply.text } }] }));
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    requests,
    replies,
    provider: (name: Name): LlmProvider => ({
      name, baseUrl: `http://127.0.0.1:${port}/${name}`, model: `modele-${name}`, apiKey: `cle-secrete-${name}`,
      contentBudget: 40_000,
    }),
    reset() {
      requests.length = 0;
      for (const name of Object.keys(replies) as Name[]) delete replies[name];
    },
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
