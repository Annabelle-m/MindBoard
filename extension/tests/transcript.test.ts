// @vitest-environment jsdom
// Transcription YouTube (spec docs/specs/extraction.md, CA-8 et CA-9). Structure relevée sur youtube.com le 15 décembre 2026.
import { beforeEach, expect, it } from 'vitest';
import { readTranscript } from '../src/lib/transcript';

const segment = (time: string, text: string) =>
  `<transcript-segment-view-model><div aria-hidden="true">${time}</div><div>secondes</div><span role="text">${text}</span></transcript-segment-view-model>`;
const PANEL = 'ytd-engagement-panel-section-list-renderer';
const EXPANDED = 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED';

/** Page dont le bouton ouvre le panneau et y place les passages, comme YouTube. */
function page(segments: string, { open = false } = {}) {
  document.body.innerHTML = `<ytd-video-description-transcript-section-renderer><button>Afficher la transcription</button></ytd-video-description-transcript-section-renderer>
    <${PANEL} visibility="${open ? EXPANDED : 'HIDDEN'}"><div id="visibility-button"><button>Fermer</button></div><div class="body">${open ? segments : ''}</div></${PANEL}>`;
  const panel = document.querySelector(PANEL)!;
  document.querySelector('ytd-video-description-transcript-section-renderer button')!.addEventListener('click', () => setTimeout(() => {
    panel.setAttribute('visibility', EXPANDED);
    panel.querySelector('.body')!.innerHTML = segments;
  }, 20));
  panel.querySelector('#visibility-button button')!.addEventListener('click', () => panel.setAttribute('visibility', 'HIDDEN'));
  return panel;
}
beforeEach(() => { document.body.innerHTML = ''; });

it('CA-8 : passages dans l’ordre, sans les minutages, puis panneau refermé', async () => {
  const panel = page(segment('0:04', 'Voici un 3.') + segment('0:09', ' Votre cerveau\n le reconnaît. '));
  expect(await readTranscript(document)).toBe('Voici un 3. Votre cerveau le reconnaît.');
  expect(panel.getAttribute('visibility')).toBe('HIDDEN');
});

it('CA-8 : panneau déjà ouvert par l’utilisateur → lu et laissé ouvert', async () => {
  const panel = page(segment('0:00', 'Bonjour.'), { open: true });
  expect(await readTranscript(document)).toBe('Bonjour.');
  expect(panel.getAttribute('visibility')).toBe(EXPANDED);
});

it('CA-8 : ancien affichage de YouTube', async () => {
  page('<ytd-transcript-segment-renderer><div class="segment-timestamp">0:01</div><yt-formatted-string class="segment-text">Ancien format.</yt-formatted-string></ytd-transcript-segment-renderer>');
  expect(await readTranscript(document)).toBe('Ancien format.');
});

it('CA-9 : pas de bouton de transcription → null', async () => {
  expect(await readTranscript(document)).toBeNull();
});

it('CA-9 : panneau qui reste vide → null après le délai, et refermé', async () => {
  const panel = page('');
  expect(await readTranscript(document, 200)).toBeNull();
  expect(panel.getAttribute('visibility')).toBe('HIDDEN');
});
