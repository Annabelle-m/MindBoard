// Faux fournisseur LLM au format d'OpenAI (POST /chat/completions), pour essayer la vraie API sans clé.
// Lancer l'API avec : GEMINI_API_KEY=factice GEMINI_BASE_URL=http://127.0.0.1:4010 (et les autres clés vides).
// Répond 500 si le prompt contient « LLM indisponible » (pour obtenir un 503 de l'API),
// et attend FAKE_LLM_DELAY_MS millisecondes avant de répondre (800 par défaut).
// FAKE_LLM_FAIL=1 : répond toujours 500 (pour tester le relais) ; FAKE_LLM_PORT : port d'écoute (4010 par défaut).
// Usage : node scripts/fake-llm.mjs
import { createServer } from 'node:http';

const delay = Number(process.env.FAKE_LLM_DELAY_MS ?? 800);
const port = Number(process.env.FAKE_LLM_PORT ?? 4010);
const alwaysFail = process.env.FAKE_LLM_FAIL === '1';

createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  await new Promise((ok) => setTimeout(ok, delay));
  if (alwaysFail || raw.includes('LLM indisponible')) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    return res.end('{"error":"panne simulée"}');
  }
  const answer = {
    title: 'Index PostgreSQL : l\'essentiel',
    sections: [
      { title: 'Idée principale', content: 'Un index **B-tree** accélère les recherches.' },
      { title: 'À retenir', content: '- Index partiels\n- Index composites' },
      // Réponse hostile : l'extension doit assainir le Markdown (B-09).
      { title: 'Pièges', content: 'Voir la [documentation](https://www.postgresql.org/docs/). <img src="http://localhost:8081/pixel" onerror="document.title=2"> [lien piégé](javascript:document.title=1) <script>document.title="piégé"</script>' },
      // Phases exigées d'un cours avec un niveau
      ...(raw.includes('Niveau : ') ? ['Mise en situation : un cas', 'Exercices', 'Corrigés'].map((title) => ({ title, content: `Contenu : ${title}.` })) : []),
    ],
  };
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: JSON.stringify(answer) } }] }));
}).listen(port, '127.0.0.1', () => console.log(`Faux LLM sur http://127.0.0.1:${port} (délai ${delay} ms${alwaysFail ? ', toujours en échec' : ''})`));
