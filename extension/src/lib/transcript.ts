// Transcription d'une vidéo YouTube (spec docs/specs/extraction.md, CA-8 et CA-9), lue dans la page comme le ferait l'utilisateur :
// on ouvre le panneau « Transcription », on lit ses passages, puis on le referme. Exécuté dans l'onglet de la vidéo.

const OPEN_BUTTON = 'ytd-video-description-transcript-section-renderer button';
/** Affichage actuel, puis l'ancien, encore servi à certains utilisateurs. */
const SEGMENTS = 'transcript-segment-view-model, ytd-transcript-segment-renderer';
const SEGMENT_TEXT = 'span[role="text"], .segment-text';
const PANEL = 'ytd-engagement-panel-section-list-renderer';
const POLL_MS = 100;
/** Passages d'une vidéo précédente : YouTube change de vidéo sans recharger la page. On leur laisse ce temps pour être remplacés. */
const STALE_MS = 1_500;

const isOpen = (panel: Element | null | undefined) => panel?.getAttribute('visibility')?.endsWith('EXPANDED') ?? false;
const openPanel = (doc: Document) =>
  [...doc.querySelectorAll(PANEL)].find((panel) => isOpen(panel) && panel.querySelector(SEGMENTS));

function textOf(panel: Element): string {
  return [...panel.querySelectorAll(SEGMENTS)]
    .map((segment) => (segment.querySelector(SEGMENT_TEXT)?.textContent ?? '').replace(/\s+/g, ' ').trim())
    .filter(Boolean).join(' ');
}

/** Texte de la transcription, ou null si la vidéo n'en a pas ou si YouTube ne l'affiche pas à temps. */
export async function readTranscript(doc: Document, timeoutMs = 8_000): Promise<string | null> {
  const already = openPanel(doc);
  if (already) return textOf(already) || null; // ouvert par l'utilisateur : on n'y touche pas

  const button = doc.querySelector<HTMLButtonElement>(OPEN_BUTTON);
  if (!button) return null;
  const stale = doc.querySelector(SEGMENTS);
  button.click();

  let panel: Element | undefined;
  for (let waited = 0; waited < timeoutMs; waited += POLL_MS) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    panel = openPanel(doc);
    if (panel && (panel.querySelector(SEGMENTS) !== stale || waited >= STALE_MS)) break;
  }
  const text = panel ? textOf(panel) : '';
  // Le panneau a pu s'ouvrir sans passage : on referme ce qu'on a ouvert
  const opened = panel ?? [...doc.querySelectorAll(PANEL)].find((p) => isOpen(p) && p.querySelector('#visibility-button'));
  opened?.querySelector<HTMLButtonElement>('#visibility-button button')?.click();
  return text || null;
}
