// Whiteboard (spec docs/specs/whiteboard.md).
// B-05 : cartes à leur position, détail d'une carte, lien vers la page, suppression, état vide.
// B-06 : glisser-déposer ; position enregistrée au relâchement, carte remise en place si l'API refuse.
// B-07 : catégories : créer, renommer, recolorer, supprimer, ranger une carte, filtrer le whiteboard.
// B-09 : dans le détail d'une carte, liste de ses résumés et cours (GET /generations?card_id=).
// B-10 : sélection de plusieurs cartes (Maj+clic) ; l'ordre de sélection devient l'ordre des sources (CA-17).
import { choosePlaylist, openPlaylist } from '../lib/playlist';
import { deletePlaylist, loadPlaylists, savePlaylist } from '../lib/saved-playlists';
import { report } from '../lib/toast';
import { askDelete } from '../lib/confirm';
import { askNewTitle } from '../lib/rename-dialog';
import { thumbnail } from '../lib/article-row';
import { forgetImage, imagesFor } from '../lib/card-images';
import { nextColor } from '../lib/category-colors';
import { shownIcon } from '../lib/category-icons';
import { askOptions } from '../lib/level';
import { icon } from '../lib/icons';
import { listCategories } from '../lib/save-card';
import {
  boardErrorMessage, cardColor, countCards, createCategory, deleteCard, deleteCategory, dragPosition, filterCards,
  isDrag, kindLabel, listCards, moveCard, safeHref, overlaps, setCardCategory, surfaceSize, tidyPositions, uncategorize, updateCategory,
  type Card, type Category, type Filter, type Position,
} from '../lib/board';
import {
  formatDate, generateFromCards, generationKindLabel, generationsErrorMessage, listGenerations, MAX_SOURCES, toggleSelection,
  type GenerationSummary,
} from '../lib/generations';
import { generationLink, type GenerationKind } from '../lib/generate';
import { mountShell } from '../lib/shell';
import { getToken, onTokenChange } from '../lib/storage';
import { toast } from '../lib/toast';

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
let filter: Filter = 'all';
/** Carte dont la liste des résumés et cours est affichée (ou en cours de chargement) dans le détail. */
let generationsFor: number | null = null;
/** Cartes choisies pour un résumé ou un cours, dans l'ordre de sélection (B-10). */
let picked: number[] = [];
/** Image de chaque carte, par identifiant (interface CA-29). */
let images = new Map<number, string | null>();
/** Positions d'avant le dernier rangement automatique, pour l'annuler. */
let beforeTidy: Map<number, Position> | null = null;
let generating = false;

function say(message = '', kind: 'ok' | 'error' = 'error'): void {
  report(status, message, kind);
}

function cardElement(card: Card): HTMLElement {
  const el = document.createElement('div');
  el.className = 'card';
  el.dataset.id = String(card.id);
  el.style.left = `${card.pos_x}px`;
  el.style.top = `${card.pos_y}px`;
  el.style.borderLeftColor = cardColor(card, categories);
  el.style.setProperty('--category', cardColor(card, categories));
  el.classList.toggle('selected', card.id === selectedId);
  const order = picked.indexOf(card.id);
  if (order >= 0) {
    el.classList.add('picked');
    const badge = document.createElement('span');
    badge.className = 'pick-order';
    badge.textContent = String(order + 1);
    badge.title = `Source n° ${order + 1}`;
    el.append(badge);
  }
  // textContent partout : titre et domaine viennent de pages non fiables (CA-9).
  const title = document.createElement('p');
  title.className = 'card-title';
  title.textContent = card.title;
  const meta = document.createElement('p');
  meta.className = 'card-meta';
  meta.textContent = `${card.domain} · ${kindLabel(card.kind)}`;
  const body = document.createElement('div');
  body.className = 'card-body';
  body.append(title, meta);
  el.prepend(thumbnail({ ...card, image: images.get(card.id) }));
  const edit = smallButton(icon('pencil'), `${card.id === selectedId ? 'Fermer' : 'Ouvrir'} le détail de « ${card.title} »`, 'card-edit',
    () => select(card.id === selectedId ? null : card.id)); // un second clic referme
  edit.addEventListener('pointerdown', (event) => event.stopPropagation()); // ne commence pas un déplacement
  el.append(body, edit);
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
    if (!dragging) return e.shiftKey || e.ctrlKey || e.metaKey ? togglePick(card.id) : select(card.id);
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
  const visible = filterCards(cards, filter);
  const { width, height } = surfaceSize(cards);
  surface.style.width = `${width}px`;
  surface.style.height = `${height}px`;
  surface.replaceChildren(...visible.map(cardElement));
  empty.hidden = cards.length > 0;
  $('filter-empty').hidden = cards.length === 0 || visible.length > 0;
  $('tidy').hidden = cards.length < 2;
  $('select-tip').hidden = cards.length === 0;
  $('tidy').classList.toggle('primary', overlaps(cards)); // des cartes se cachent : le bouton attire l'œil
}

/** Barre latérale : filtres avec le nombre de cartes, et pour chaque catégorie, renommer et supprimer. */
function renderSidebar(): void {
  const counts = countCards(cards);
  $('count-all').textContent = String(counts.all);
  $('count-none').textContent = String(counts.none);
  $('category-list').replaceChildren(...categories.map((category) => {
    const li = document.createElement('li');
    li.dataset.id = String(category.id);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'filter';
    button.dataset.filter = String(category.id);
    const image = shownIcon(category);
    const swatch = document.createElement('span');
    swatch.className = 'filter-icon';
    swatch.style.setProperty('--category', category.color);
    swatch.append(image ? icon(image) : category.name.charAt(0).toUpperCase());
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = category.name;
    const count = document.createElement('span');
    count.className = 'count';
    count.textContent = String(counts.byCategory.get(category.id) ?? 0);
    button.append(swatch, name, count);
    const edit = smallButton(icon('pencil'), `Modifier ${category.name}`, 'edit', () => editCategory(li, category));
    const remove = smallButton(icon('trash'), `Supprimer ${category.name}`, 'delete', () => removeCategory(category));
    li.append(button, edit, remove);
    return li;
  }));
  for (const b of document.querySelectorAll<HTMLButtonElement>('#sidebar .filter')) {
    b.classList.toggle('active', b.dataset.filter === String(filter));
  }
}

function smallButton(content: string | Node, label: string, className: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `small ${className}`;
  b.append(content);
  b.title = label;
  b.setAttribute('aria-label', label);
  b.addEventListener('click', onClick);
  return b;
}

function renderAll(): void {
  if (selectedId !== null && !filterCards(cards, filter).some((c) => c.id === selectedId)) selectedId = null;
  renderCards();
  renderSidebar();
  renderDetail();
  renderSelection();
}

/** Ajoute la carte à la fin de la sélection, ou l'en retire. */
function togglePick(id: number): void {
  const result = toggleSelection(picked, id);
  if (result.full) say(`${MAX_SOURCES} cartes au plus par résumé ou cours.`);
  picked = result.selection;
  renderAll();
}

function renderSelection(): void {
  $('selection-bar').hidden = picked.length === 0 && !generating;
  $('selection-count').textContent = picked.length === 1
    ? '1 carte sélectionnée'
    : `${picked.length} cartes sélectionnées, dans l'ordre des numéros`;
  for (const id of ['selection-playlist', 'selection-play', 'selection-clear']) {
    $<HTMLButtonElement>(id).disabled = generating || picked.length === 0;
  }
  $('selection-generating').hidden = !generating;
  $('selection-bar').classList.toggle('busy', generating);
  for (const id of ['detail-summary', 'detail-course']) $<HTMLButtonElement>(id).disabled = generating;
  const pick = $<HTMLButtonElement>('detail-pick');
  pick.textContent = picked.includes(selectedId ?? NaN) ? 'Retirer de la sélection' : 'Ajouter à la sélection';
}

/** Résumé ou cours de plusieurs cartes, ou de la carte ouverte (CA-15 : attente, boutons désactivés, message en cas de 503). */
async function generate(kind: GenerationKind, cardIds: number[]): Promise<void> {
  if (generating || cardIds.length === 0) return;
  const options = await askOptions(kind);
  if (options === null) return; // fenêtre fermée sans choisir
  generating = true;
  say();
  renderSelection();
  try {
    const id = await generateFromCards(kind, cardIds, options);
    picked = picked.filter((cardId) => !cardIds.includes(cardId));
    generationsFor = null; // la liste du détail sera relue avec la nouvelle génération
    await chrome.tabs.create({ url: chrome.runtime.getURL(generationLink(id)) });
    say(`${generationKindLabel(kind)} prêt : ouvert dans un nouvel onglet.`, 'ok');
  } catch (e) {
    say(generationsErrorMessage(e));
  } finally {
    generating = false;
    renderAll();
  }
}

$('detail-summary').addEventListener('click', () => { if (selectedId !== null) void generate('summary', [selectedId]); });
$('detail-course').addEventListener('click', () => { if (selectedId !== null) void generate('course', [selectedId]); });

/** Enregistre de nouvelles positions ; seules les cartes qui bougent sont envoyées. */
async function place(positions: Map<number, Position>): Promise<void> {
  for (const card of cards) {
    const target = positions.get(card.id);
    if (!target || (target.pos_x === card.pos_x && target.pos_y === card.pos_y)) continue;
    const saved = await moveCard(card.id, target);
    card.pos_x = saved.pos_x;
    card.pos_y = saved.pos_y;
  }
}

/** Range les cartes en colonnes, une par catégorie (CA-10). L'ancienne disposition reste récupérable. */
async function arrange(positions: Map<number, Position>, done: () => void): Promise<void> {
  const button = $<HTMLButtonElement>('tidy');
  button.disabled = true;
  try {
    await place(positions);
    done();
  } catch (e) {
    say(`Les cartes n'ont pas toutes été rangées : ${boardErrorMessage(e)}`);
  } finally {
    button.disabled = false;
    renderCards();
  }
}
$('tidy').addEventListener('click', () => {
  beforeTidy = new Map(cards.map(({ id, pos_x, pos_y }) => [id, { pos_x, pos_y }]));
  void arrange(tidyPositions(cards, categories), () => {
    const undo = smallButton('Annuler', 'Remettre les cartes à leur place', 'undo', () => {
      const previous = beforeTidy;
      beforeTidy = null;
      if (previous) void arrange(previous, () => say('Cartes remises à leur place.', 'ok'));
    });
    report(status, 'Cartes rangées par catégorie. ', 'ok', undo); // « Annuler » reste dans le message
    $('board-scroll').scrollTo({ left: 0, top: 0, behavior: 'smooth' });
  });
});
// Avec une sélection, « Playlist » la lit dans l'ordre des numéros ; sans sélection, elle propose les playlists enregistrées (CA-15).
function startPlaylist(): void {
  const chosen = picked.flatMap((id) => cards.find((card) => card.id === id) ?? []);
  const onClose = () => void renderPlaylists();
  if (!chosen.length) return void choosePlaylist(cards, onClose);
  openPlaylist(chosen, { all: true, library: cards, onClose });
}

/** « Mes playlists », sous les catégories : un clic ouvre le lecteur sur la playlist (CA-19). */
async function renderPlaylists(): Promise<void> {
  const known = new Map(cards.map((card) => [card.id, card]));
  const playlists = (await loadPlaylists())
    .map((p) => ({ name: p.name, cards: p.cardIds.flatMap((id) => known.get(id) ?? []) }))
    .filter((p) => p.cards.length);
  $('playlists-empty').hidden = playlists.length > 0;
  $('playlist-list').replaceChildren(...playlists.map((p) => {
    const count = document.createElement('span');
    count.className = 'count';
    count.textContent = String(p.cards.length);
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = p.name;
    const icon_ = document.createElement('span');
    icon_.className = 'filter-icon';
    icon_.append(icon('play'));
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'filter';
    open.append(icon_, name, count);
    open.addEventListener('click', () => openPlaylist(p.cards, { all: true, library: cards, open: p.name, onClose: () => void renderPlaylists() }));
    const item = document.createElement('li');
    item.append(open, smallButton(icon('trash'), `Supprimer la playlist « ${p.name} »`, 'delete', async () => {
      if (!await askDelete(`Supprimer la playlist « ${p.name} » ?`, 'Ses cartes restent sur le whiteboard.')) return;
      await deletePlaylist(p.name);
      await renderPlaylists();
      say('Playlist supprimée.', 'ok');
    }));
    return item;
  }));
}
$('playlist').addEventListener('click', startPlaylist);
$('selection-play').addEventListener('click', startPlaylist);
$('selection-playlist-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = $<HTMLInputElement>('selection-playlist-name');
  const name = input.value.trim();
  if (!name || !picked.length) return;
  await savePlaylist({ name, cardIds: [...picked] });
  input.value = '';
  await renderPlaylists();
  // « Lire » ouvre aussitôt ce qui vient d'être enregistré ; la sélection reste en place
  const play = document.createElement('button');
  play.type = 'button';
  play.textContent = 'Lire';
  play.addEventListener('click', startPlaylist);
  report(status, `Playlist « ${name} » enregistrée. `, 'ok', play);
});
$('selection-clear').addEventListener('click', () => {
  picked = [];
  renderAll();
});
$('detail-pick').addEventListener('click', () => {
  if (selectedId !== null) togglePick(selectedId);
});

$('sidebar').addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('.filter[data-filter]'); // une playlist a le même style, sans filtre;
  if (!button) return;
  const value = button.dataset.filter!;
  filter = value === 'all' || value === 'none' ? value : Number(value);
  renderAll();
});

/** Après une modification, on relit les catégories : l'API les renvoie triées par nom. */
async function refreshCategories(): Promise<void> {
  categories = await listCategories();
}

$<HTMLFormElement>('category-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const nameInput = $<HTMLInputElement>('category-name');
  try {
    await createCategory({ name: nameInput.value, color: $<HTMLInputElement>('category-color').value });
    await refreshCategories();
    nameInput.value = '';
    $<HTMLInputElement>('category-color').value = nextColor(categories);
    say('Catégorie créée.', 'ok');
  } catch (e) {
    say(boardErrorMessage(e));
  }
  renderAll();
});

function editCategory(li: HTMLElement, category: Category): void {
  const form = document.createElement('form');
  form.className = 'edit-form';
  const name = document.createElement('input');
  name.value = category.name;
  name.required = true;
  name.maxLength = 50;
  name.setAttribute('aria-label', 'Nom');
  const color = document.createElement('input');
  color.type = 'color';
  color.value = category.color;
  color.setAttribute('aria-label', 'Couleur');
  const save = document.createElement('button');
  save.type = 'submit';
  save.className = 'primary';
  save.textContent = 'Enregistrer';
  const cancel = smallButton('Annuler', 'Annuler', 'cancel', () => renderSidebar());
  const buttons = document.createElement('div');
  buttons.className = 'pair';
  buttons.append(save, cancel);
  form.append(name, color, buttons);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      await updateCategory(category.id, { name: name.value, color: color.value });
      await refreshCategories();
      say('Catégorie modifiée.', 'ok');
      renderAll();
    } catch (e) {
      say(boardErrorMessage(e)); // le formulaire reste ouvert pour corriger
    }
  });
  li.replaceChildren(form);
  name.focus();
}

async function removeCategory(category: Category): Promise<void> {
  const n = countCards(cards).byCategory.get(category.id) ?? 0;
  if (!await askDelete(`Supprimer la catégorie « ${category.name} » ?`, `Ses ${n} carte(s) sont conservées et deviennent non rangées.`)) return;
  try {
    await deleteCategory(category.id);
    cards = uncategorize(cards, category.id);
    await refreshCategories();
    if (filter === category.id) filter = 'all';
    say('Catégorie supprimée.', 'ok');
  } catch (e) {
    say(boardErrorMessage(e));
  }
  renderAll();
}

function renderDetail(): void {
  const card = cards.find((c) => c.id === selectedId);
  detail.hidden = !card;
  if (!card) {
    generationsFor = null;
    return;
  }
  $('detail-cover').replaceChildren(thumbnail({ ...card, image: images.get(card.id) }));
  $('detail-cover').style.setProperty('--category', cardColor(card, categories));
  $('detail-title').textContent = card.title;
  $('detail-meta').textContent = `${card.domain} · ${kindLabel(card.kind)}`;
  const link = $<HTMLAnchorElement>('detail-link');
  const href = safeHref(card.url);
  link.hidden = href === null;
  if (href) link.href = href;
  const select = $<HTMLSelectElement>('detail-category');
  select.replaceChildren(new Option('Non rangée', ''), ...categories.map((c) => new Option(c.name, String(c.id))));
  select.value = card.category_id === null ? '' : String(card.category_id);
  if (generationsFor !== card.id) void loadGenerations(card.id);
}

/** Résumés et cours de la carte, les plus récents d'abord ; chacun s'ouvre dans un onglet. */
async function loadGenerations(cardId: number): Promise<void> {
  generationsFor = cardId;
  const list = $('detail-generations');
  const info = $('detail-generations-status');
  list.replaceChildren();
  info.textContent = 'Chargement…';
  let generations: GenerationSummary[];
  try {
    generations = await listGenerations(cardId);
  } catch (e) {
    if (generationsFor === cardId) info.textContent = boardErrorMessage(e);
    return;
  }
  if (generationsFor !== cardId) return; // une autre carte a été ouverte entre-temps
  info.textContent = generations.length ? '' : 'Aucun résumé ni cours pour cette carte.';
  list.replaceChildren(...generations.map((g) => {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = generationLink(g.id);
    a.target = '_blank';
    a.textContent = g.title;
    const meta = document.createElement('span');
    meta.className = 'muted';
    meta.textContent = `${generationKindLabel(g.kind)} · ${formatDate(g.created_at)}`;
    li.append(a, meta);
    return li;
  }));
}

$<HTMLSelectElement>('detail-category').addEventListener('change', async (event) => {
  const card = cards.find((c) => c.id === selectedId);
  if (!card) return;
  const value = (event.target as HTMLSelectElement).value;
  try {
    const saved = await setCardCategory(card.id, value ? Number(value) : null);
    card.category_id = saved.category_id;
    say();
    const name = categories.find((c) => c.id === saved.category_id)?.name;
    toast('Modification effectuée', name ? `Article rangé dans «\u00a0${name}\u00a0».` : "L'article n'est plus rangé.");
  } catch (e) {
    say(boardErrorMessage(e));
  }
  renderAll();
});

function select(id: number | null): void {
  selectedId = id;
  renderAll();
}

$('detail-close').addEventListener('click', () => select(null));
$('detail-rename').addEventListener('click', async () => {
  const card = cards.find((c) => c.id === selectedId);
  if (!card) return;
  const title = await askNewTitle(card);
  if (title === null) return;
  card.title = title;
  renderAll();
  say('Carte renommée.', 'ok');
});

$('detail-delete').addEventListener('click', async () => {
  const card = cards.find((c) => c.id === selectedId);
  if (!card || !await askDelete(`Supprimer la carte « ${card.title} » ?`, 'Les résumés et cours qui la citent sont conservés.')) return;
  try {
    await deleteCard(card.id);
    await forgetImage(card.url);
    cards = cards.filter((c) => c.id !== card.id);
    picked = picked.filter((id) => id !== card.id);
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
  const found = await imagesFor(cards.map((card) => card.url));
  images = new Map(cards.map((card, i) => [card.id, found[i] ?? null]));
  $<HTMLInputElement>('category-color').value = nextColor(categories);
  picked = picked.filter((id) => cards.some((c) => c.id === id));
  void renderPlaylists();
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

// --- Texte d'explication (CA-12) : ouvert à la première visite, puis à la demande ---
const GUIDE_KEY = 'whiteboard-guide-seen';
function showGuide(visible: boolean): void {
  $('guide').hidden = !visible;
  $('guide-toggle').setAttribute('aria-expanded', String(visible));
  if (!visible) localStorage.setItem(GUIDE_KEY, '1');
}
$('guide-toggle').addEventListener('click', () => showGuide(Boolean($('guide').hidden)));
$('guide-close').addEventListener('click', () => showGuide(false));
showGuide(localStorage.getItem(GUIDE_KEY) === null);

void mountShell((user) => { if (user) renderSidebar(); }); // les icônes choisies sont lues avec la session
onTokenChange((token) => void render(token));
await render(await getToken());
