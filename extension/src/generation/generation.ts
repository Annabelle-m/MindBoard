// Vue d'une génération, version minimale ouverte par le popup à la fin d'un résumé ou d'un cours (B-08).
// B-09 la complète : Markdown assaini par DOMPurify, sources cliquables, fournisseur et modèle.
import { api } from '../lib/api';
import { boardErrorMessage } from '../lib/board';

interface Generation {
  id: number;
  title: string;
  sections: { position: number; title: string; content: string }[];
}

const status = document.getElementById('status')!;
const id = Number(new URLSearchParams(location.search).get('id'));

try {
  const { generation } = await api<{ generation: Generation }>(`/generations/${id}`);
  document.title = `MindBoard · ${generation.title}`;
  // Texte brut pour l'instant : la réponse du LLM n'est pas fiable (textContent, jamais innerHTML).
  document.getElementById('generation-title')!.textContent = generation.title;
  document.getElementById('sections')!.replaceChildren(...generation.sections.map((section) => {
    const block = document.createElement('section');
    const h2 = document.createElement('h2');
    h2.textContent = section.title;
    const text = document.createElement('p');
    text.className = 'plain';
    text.textContent = section.content;
    block.append(h2, text);
    return block;
  }));
  document.getElementById('generation')!.hidden = false;
} catch (e) {
  status.textContent = boardErrorMessage(e);
  status.className = 'error';
}
