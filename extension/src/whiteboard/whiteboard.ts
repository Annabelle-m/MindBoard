// Whiteboard (spec docs/specs/whiteboard.md).
// B-05 : cartes à leur position, détail d'une carte, lien vers la page, suppression, état vide.
import { listCategories } from '../lib/save-card';
import {
  boardErrorMessage, cardColor, deleteCard, kindLabel, listCards, safeHref, surfaceSize,
  type Card, type Category,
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
  el.addEventListener('click', () => select(card.id));
  return el;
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
