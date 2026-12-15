// Whiteboard (spec docs/specs/whiteboard.md).
// B-05 : cartes à leur position, détail d'une carte, lien vers la page, suppression, état vide.
// B-06 : glisser-déposer ; position enregistrée au relâchement, carte remise en place si l'API refuse.
import { listCategories } from '../lib/save-card';
import {
  boardErrorMessage, cardColor, deleteCard, dragPosition, isDrag, kindLabel, listCards, moveCard, safeHref,
  surfaceSize, type Card, type Category,
} from '../lib/board';
import { getToken, onTokenChange } from '../lib/storage';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const loggedOut = $('logged-out');
const board = $('board');
const surface = $('surface');
const empty = $('empty');
const detail = $('detail');
const status = $('status');

let cards: Card[] = [];
let categories: Category[] = [];
let selectedId: number | null = null;

function say(message = '', kind: 'ok' | 'error' = 'error'): void {
  status.textContent = message;
  status.className = kind;
}

function cardElement(card: Card): HTMLElement {
  const el = document.createElement('div');
  el.className = 'card';
  el.dataset.id = String(card.id);
  el.style.left = `${card.pos_x}px`;
  el.style.top = `${card.pos_y}px`;
  el.style.borderLeftColor = cardColor(card, categories);
  el.classList.toggle('selected', card.id === selectedId);
  // textContent partout : titre et domaine viennent de pages non fiables (CA-9).
  const title = document.createElement('p');
  title.className = 'card-title';
  title.textContent = card.title;
  const meta = document.createElement('p');
  meta.className = 'card-meta';
  meta.textContent = `${card.domain} · ${kindLabel(card.kind)}`;
  el.append(title, meta);
  el.addEventListener('pointerdown', (event) => startDrag(event, el, card));
  return el;
}

/** Un appui suivi d'un mouvement déplace la carte ; un appui sans mouvement ouvre son détail. */
function startDrag(event: PointerEvent, el: HTMLElement, card: Card): void {
  if (event.button !== 0) return;
  const start = { pos_x: card.pos_x, pos_y: card.pos_y };
  const delta = (e: PointerEvent) => ({ dx: e.clientX - event.clientX, dy: e.clientY - event.clientY });
  let dragging = false;
  el.setPointerCapture(event.pointerId);

  const onMove = (e: PointerEvent) => {
    if (!dragging && !isDrag(delta(e))) return;
    dragging = true;
    el.classList.add('dragging');
    const p = dragPosition(start, delta(e));
    el.style.left = `${p.pos_x}px`;
    el.style.top = `${p.pos_y}px`;
  };
  const stop = () => {
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onCancel);
    el.classList.remove('dragging');
  };
  const onCancel = () => {
    stop();
    renderCards(); // remet la carte à sa position enregistrée
  };
  const onUp = async (e: PointerEvent) => {
    stop();
    if (!dragging) return select(card.id);
    try {
      const saved = await moveCard(card.id, dragPosition(start, delta(e)));
      card.pos_x = saved.pos_x;
      card.pos_y = saved.pos_y;
      say();
    } catch (err) {
      say(`La carte n'a pas pu être déplacée : ${boardErrorMessage(err)}`);
    }
    renderCards(); // nouvelle position si l'API l'a enregistrée, position d'origine sinon (CA-3)
  };
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onCancel);
}

function renderCards(): void {
  const { width, height } = surfaceSize(cards);
  surface.style.width = `${width}px`;
  surface.style.height = `${height}px`;
  surface.replaceChildren(...cards.map(cardElement));
  empty.hidden = cards.length > 0;
}

function renderDetail(): void {
  const card = cards.find((c) => c.id === selectedId);
  detail.hidden = !card;
  if (!card) return;
  $('detail-title').textContent = card.title;
  $('detail-meta').textContent = `${card.domain} · ${kindLabel(card.kind)}`;
  const link = $<HTMLAnchorElement>('detail-link');
  const href = safeHref(card.url);
  link.hidden = href === null;
  if (href) link.href = href;
}

function select(id: number | null): void {
  selectedId = id;
  renderCards();
  renderDetail();
}

$('detail-close').addEventListener('click', () => select(null));

$('detail-delete').addEventListener('click', async () => {
  const card = cards.find((c) => c.id === selectedId);
  if (!card || !confirm(`Supprimer la carte « ${card.title} » ? Les résumés et cours qui la citent sont conservés.`)) return;
  try {
    await deleteCard(card.id);
    cards = cards.filter((c) => c.id !== card.id);
    select(null);
    say('Carte supprimée.', 'ok');
  } catch (e) {
    say(boardErrorMessage(e));
  }
});

async function load(): Promise<void> {
  try {
    [cards, categories] = await Promise.all([listCards(), listCategories()]);
  } catch (e) {
    say(boardErrorMessage(e));
    return;
  }
  // Lien « Ouvrir la carte » du popup : whiteboard.html?card=42 (B-04).
  const wanted = Number(new URLSearchParams(location.search).get('card'));
  select(cards.some((c) => c.id === wanted) ? wanted : null);
  if (selectedId !== null) surface.querySelector<HTMLElement>(`[data-id="${selectedId}"]`)?.scrollIntoView({ block: 'center', inline: 'center' });
}

async function render(token: string | null): Promise<void> {
  loggedOut.hidden = token !== null;
  board.hidden = token === null;
  if (token !== null) await load();
}

onTokenChange((token) => void render(token));
await render(await getToken());
