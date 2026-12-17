// Lecteur en playlist du whiteboard (spec docs/specs/whiteboard.md, CA-15 à CA-20) : l'élément en cours au centre,
// une flèche de chaque côté, la liste à droite. Site d'origine, résumé ou cours de chaque carte ; la liste s'enregistre.
import { kindLabel, safeHref, type Card } from './board';
import { youtubeThumbnail } from './card-images';
import { el, link } from './dom';
import { generationLink, type GenerationKind } from './generate';
import { courseSteps, sectionBlock } from './generation-view';
import { formatDate, generateFromCards, generationKindLabel, generationsErrorMessage, getGeneration, listGenerations, type Generation } from './generations';
import { icon } from './icons';
import { askOptions } from './level';
import { openModal } from './modal';
import { allowFraming, allowYoutubePlayer, embedUrl, isYoutube, onVideoEnd, removePlayerRules, YOUTUBE_ORIGIN } from './player';
import { deletePlaylist, loadPlaylists, savePlaylist } from './saved-playlists';
import { originPattern } from './storage';
import { generateButton } from './ui';

type Mode = 'original' | GenerationKind;
const MODES: [Mode, string][] = [['original', 'Original'], ['summary', 'Résumé'], ['course', 'Cours']];
const AUTO_KEY = 'playlist-autoplay';
/** Générations en cours (« carte-type ») : elles continuent si on change de carte ou si on ferme le lecteur. */
const generating = new Set<string>();

/** Ordre de départ : colonne par colonne, de haut en bas, comme le tableau se lit. */
export function boardOrder(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => a.pos_x - b.pos_x || a.pos_y - b.pos_y);
}

const isVideo = (card: Card) => card.kind === 'video' || isYoutube(card.url);

function button(className: string, label: string, content: (Node | string)[], onClick: () => void): HTMLButtonElement {
  const element = el('button', className, ...content);
  element.type = 'button';
  element.setAttribute('aria-label', label);
  element.title = label;
  element.addEventListener('click', onClick);
  return element;
}

/** Fenêtre « Mes playlists » : un clic sur l'une d'elles ouvre le lecteur (CA-19). */
export async function choosePlaylist(library: Card[], onClose: () => void = () => {}): Promise<void> {
  const known = new Map(library.map((card) => [card.id, card]));
  const list = el('ul', 'playlist-choices');
  const empty = el('p', 'muted', 'Aucune playlist enregistrée. Sélectionnez des cartes (Maj + clic), nommez la playlist puis enregistrez-la.');
  const dialog = openModal('Mes playlists', [list, empty], { className: 'playlist-chooser', onClose });
  async function render(): Promise<void> {
    const playlists = (await loadPlaylists())
      .map((p) => ({ name: p.name, cards: p.cardIds.flatMap((id) => known.get(id) ?? []) }))
      .filter((p) => p.cards.length);
    empty.hidden = playlists.length > 0;
    list.replaceChildren(...playlists.map((p) => {
      const play = button('playlist-choice', `Lire la playlist « ${p.name} »`,
        [icon('play'), el('span', 'playlist-title', p.name), el('span', 'muted', `${p.cards.length} à lire`)], () => {
          dialog.close();
          openPlaylist(p.cards, { all: true, library, open: p.name, onClose });
        });
      const remove = button('icon-button', `Supprimer la playlist « ${p.name} »`, [icon('trash')], async () => {
        await deletePlaylist(p.name);
        await render();
      });
      return el('li', '', play, remove);
    }));
  }
  await render();
}

/** Texte de l'IA déjà produit pour cette carte seule, le plus récent d'abord. */
async function existing(cardId: number, kind: GenerationKind) {
  for (const summary of await listGenerations(cardId)) {
    if (summary.kind !== kind) continue;
    const generation = await getGeneration(summary.id);
    if (generation.sources.length === 1) return generation;
  }
  return null;
}

/** À appeler directement depuis un clic : la demande d'accès au lecteur YouTube l'exige. */
export function openPlaylist(cards: Card[], { all = false, library = cards, open = '', onClose = () => {} } = {}): void {
  let every = cards.filter((card) => safeHref(card.url));
  let withVideos = every.some(isVideo);
  let showAll = all || !withVideos;
  let queue: Card[] = [];
  let current = 0;
  let mode: Mode = 'original';
  let stopWatching = () => {}; // fin de la vidéo affichée (CA-20)
  let asked = 0; // le dernier affichage demandé gagne : une réponse tardive est ignorée
  const youtube: Promise<boolean> = every.some((card) => isYoutube(card.url))
    ? chrome.permissions.request({ origins: [YOUTUBE_ORIGIN] })
      .then(async (granted) => { if (granted) await allowYoutubePlayer().catch(() => {}); return granted; }).catch(() => false)
    : Promise.resolve(false);

  const stage = el('section', 'playlist-stage');
  const list = el('ol', 'playlist-items');
  const position = el('p', 'muted playlist-position');
  position.setAttribute('aria-live', 'polite');
  const previous = button('icon-button playlist-arrow back', 'Précédent', [icon('chevron')], () => go(current - 1));
  const next = button('icon-button playlist-arrow', 'Suivant', [icon('chevron')], () => go(current + 1));
  const modes = el('div', 'playlist-modes', ...MODES.map(([value, label]) => {
    const choice = button('', label, [label], () => { mode = value; void show(); });
    choice.dataset.mode = value;
    return choice;
  }));
  modes.setAttribute('role', 'group');
  modes.setAttribute('aria-label', 'Contenu');

  const box = el('input');
  box.type = 'checkbox';
  box.checked = showAll;
  box.addEventListener('change', () => { showAll = box.checked; refill(); });
  const filter = el('label', 'playlist-all', box, 'Articles et autres');

  const autoBox = el('input');
  autoBox.type = 'checkbox';
  autoBox.checked = localStorage.getItem(AUTO_KEY) !== 'off';
  autoBox.addEventListener('change', () => localStorage.setItem(AUTO_KEY, autoBox.checked ? 'on' : 'off'));
  const autoplay = el('label', 'playlist-auto', autoBox, 'Lecture automatique');
  autoplay.title = 'À la fin d\'une vidéo, passer à la suite';

  // Playlists enregistrées (CA-19)
  const saved = el('select', 'playlist-saved');
  saved.setAttribute('aria-label', 'Mes playlists');
  const remove = button('icon-button playlist-delete', 'Supprimer cette playlist', [icon('trash')], async () => {
    await deletePlaylist(saved.value);
    await listSaved();
  });
  const name = el('input');
  name.placeholder = 'Nom de la playlist';
  name.maxLength = 80;
  name.required = true;
  name.setAttribute('aria-label', 'Nom de la playlist');
  const save = el('button', 'primary', 'Enregistrer');
  save.type = 'submit';
  const form = el('form', 'playlist-save', name, save);
  const note = el('p', 'muted playlist-note');
  note.setAttribute('role', 'status');

  async function listSaved(selected = ''): Promise<void> {
    const known = new Set(library.map((card) => card.id));
    const playlists = (await loadPlaylists()).filter((p) => p.cardIds.some((id) => known.has(id)));
    const option = (value: string, label: string) => Object.assign(el('option', '', label), { value });
    saved.replaceChildren(option('', 'Mes playlists…'), ...playlists.map((p) => option(p.name, `${p.name} (${p.cardIds.filter((id) => known.has(id)).length})`)));
    saved.value = selected;
    saved.hidden = playlists.length === 0;
    remove.hidden = !selected;
  }
  async function load(): Promise<void> {
    const playlist = (await loadPlaylists()).find((p) => p.name === saved.value);
    remove.hidden = !playlist;
    if (!playlist) return;
    name.value = playlist.name;
    every = playlist.cardIds.map((id) => library.find((card) => card.id === id)).filter((card): card is Card => !!card && !!safeHref(card.url));
    withVideos = every.some(isVideo);
    showAll = box.checked = true;
    queue = [];
    current = 0;
    refill();
  }
  saved.addEventListener('change', () => void load());
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const title = name.value.trim();
    if (!title || !queue.length) return;
    await savePlaylist({ name: title, cardIds: queue.map((card) => card.id) });
    await listSaved(title);
    note.textContent = 'Playlist enregistrée.';
  });
  void listSaved(open).then(() => (open ? load() : undefined));

  const side = el('aside', 'playlist-side', el('div', 'playlist-library', saved, remove), el('div', 'playlist-options', autoplay, filter), list, position, form, note);

  function refill(): void {
    const kept = queue[current];
    // L'ordre choisi est conservé ; les cartes ajoutées arrivent à la suite.
    const wanted = every.filter((card) => showAll || isVideo(card));
    queue = [...queue.filter((card) => wanted.includes(card)), ...wanted.filter((card) => !queue.includes(card))];
    current = Math.max(0, queue.indexOf(kept!));
    filter.hidden = !(withVideos && every.some((card) => !isVideo(card)));
    autoplay.hidden = !withVideos;
    renderList();
    if (queue[current] !== kept) void show();
  }

  function go(index: number): void {
    if (!queue[index]) return;
    current = index;
    renderList();
    void show();
  }

  function move(index: number, step: -1 | 1): void {
    const [card] = queue.splice(index, 1);
    queue.splice(index + step, 0, card!);
    if (current === index) current += step;
    else if (current === index + step) current -= step;
    renderList();
  }

  function renderList(): void {
    list.replaceChildren(...queue.map((card, index) => {
      const source = youtubeThumbnail(card.url);
      const thumbnail = source ? el('img', 'playlist-thumb') : el('span', 'playlist-thumb', icon(isVideo(card) ? 'play' : 'doc'));
      if (source) Object.assign(thumbnail, { src: source, alt: '' });
      const up = button('icon-button up', `Monter « ${card.title} »`, [icon('chevron')], () => move(index, -1));
      const down = button('icon-button down', `Descendre « ${card.title} »`, [icon('chevron')], () => move(index, 1));
      up.disabled = index === 0;
      down.disabled = index === queue.length - 1;
      const title = button('playlist-name', `Lire « ${card.title} »`,
        [el('span', 'playlist-title', card.title), el('span', 'muted', kindLabel(card.kind))], () => go(index));
      const line = el('li', '', thumbnail, title, el('span', 'playlist-moves', up, down));
      if (index === current) line.setAttribute('aria-current', 'true');
      return line;
    }));
    position.textContent = `${current + 1} / ${queue.length}`;
    previous.disabled = current <= 0;
    next.disabled = current >= queue.length - 1;
  }

  const newTab = (href: string, className: string, label: string) => {
    const anchor = link(href, className, label);
    anchor.target = '_blank';
    anchor.rel = 'noopener';
    return anchor;
  };

  /** Le site d'origine dans le lecteur. L'accès au site est demandé une fois, au clic sur le bouton. */
  async function showSite(card: Card, put: (...content: Node[]) => void): Promise<void> {
    const url = safeHref(card.url)!;
    const origins = [originPattern(url)];
    const frame = async () => {
      // Navigateur qui refuse la règle : le cadre est tenté quand même, le lien « nouvel onglet » reste
      await allowFraming([...new Set(queue.map((c) => new URL(c.url).hostname))]).catch(() => {});
      const site = el('iframe', 'playlist-site');
      site.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups');
      site.src = url;
      site.title = card.title;
      put(site, newTab(url, 'more', 'Ouvrir dans un nouvel onglet'));
    };
    if (await chrome.permissions.contains({ origins })) return frame();
    const allow = button('primary pill', 'Afficher le site', ['Afficher le site'], () => {
      void chrome.permissions.request({ origins }).then((granted) => { if (granted) return frame(); });
    });
    const source = youtubeThumbnail(card.url);
    put(el('div', 'playlist-empty',
      source ? Object.assign(el('img'), { src: source, alt: '' }) : el('span', 'playlist-empty-icon', icon('doc')),
      el('h3', '', card.title),
      el('p', 'muted', `${new URL(url).hostname} · votre navigateur demandera l'accès à ce site, une seule fois.`),
      allow, newTab(url, 'more', 'Ouvrir dans un nouvel onglet')));
  }

  /** Même présentation que la page de lecture d'un résumé ou d'un cours. */
  function reading(generation: Generation): HTMLElement {
    const sections = el('div', '', ...generation.sections.map(sectionBlock));
    const steps = generation.kind === 'course' ? courseSteps(generation.sections, sections.children) : [];
    const date = formatDate(generation.created_at);
    const article = el('article', '',
      el('p', 'kind-label', generationKindLabel(generation.kind)),
      el('h1', '', generation.title),
      el('p', 'muted', `${date ? `${date} · ` : ''}Généré par ${generation.provider} (modèle ${generation.model})`),
      ...(steps.length ? [el('ol', 'course-steps', ...steps)] : []),
      sections,
      el('p', '', newTab(generationLink(generation.id), 'more', generation.kind === 'course' ? "S'exercer sur la page du cours" : 'Ouvrir en pleine page')));
    article.lang = generation.language ?? 'fr';
    return el('div', 'playlist-reading generation-page', article);
  }

  async function show(): Promise<void> {
    const card = queue[current];
    const turn = ++asked;
    stopWatching();
    for (const choice of modes.querySelectorAll('button')) choice.setAttribute('aria-pressed', String(choice.dataset.mode === mode));
    if (!card) return stage.replaceChildren();
    const put = (...content: Node[]) => { if (turn === asked) stage.replaceChildren(...content); };
    const wait = (text: string) => put(el('p', 'generating', el('span', 'spinner'), text));
    const fail = (error: unknown) => put(el('p', 'error', generationsErrorMessage(error)));
    wait('Chargement…');

    if (mode === 'original') {
      const embed = isVideo(card) ? embedUrl(card.url) : null;
      if (!embed) return showSite(card, put);
      if (!isYoutube(card.url) || await youtube) {
        const frame = el('iframe');
        frame.src = embed;
        frame.title = card.title;
        frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
        if (turn === asked) stopWatching = onVideoEnd(frame, () => { if (autoBox.checked) go(current + 1); });
        return put(el('h3', '', card.title), frame, newTab(card.url, 'more', 'Ouvrir la page originale'));
      }
      return put(el('h3', '', card.title), el('p', 'muted', "Sans l'accès au lecteur YouTube, la vidéo se regarde sur YouTube."),
        newTab(card.url, 'more', 'Ouvrir la page originale'));
    }

    const kind = mode;
    const key = `${card.id}-${kind}`;
    /** Même pastille, mêmes choix et même attente que sur l'accueil (CA-17). */
    const offer = (error?: unknown) => {
      const busy = generating.has(key);
      return el('div', 'playlist-empty', el('span', 'playlist-empty-icon', icon(kind === 'course' ? 'bolt' : 'doc')),
        el('h3', '', card.title),
        error ? el('p', 'error', generationsErrorMessage(error))
          : busy ? el('p', 'generating', el('span', 'spinner'), 'Traitement en cours…')
            : el('p', 'muted', `Pas encore de ${kind === 'course' ? 'cours' : 'résumé'} pour cette carte.`),
        generateButton(kind, { subject: card.title, disabled: busy, onClick: () => void generate() }));
    };
    const generate = async () => {
      const options = await askOptions(kind);
      if (options === null || generating.has(key)) return; // fenêtre fermée sans choisir
      const here = () => body.isConnected && queue[current] === card && mode === kind; // on a pu changer de carte, et revenir
      const replace = (content: Node) => { if (here()) { asked++; stage.replaceChildren(content); } };
      generating.add(key);
      replace(offer());
      try {
        const generation = await getGeneration(await generateFromCards(kind, [card.id], options));
        generating.delete(key);
        replace(reading(generation));
      } catch (e) {
        generating.delete(key);
        replace(offer(e));
      }
    };
    if (generating.has(key)) return put(offer());
    try {
      const found = await existing(card.id, kind);
      put(found ? reading(found) : offer());
    } catch (e) {
      fail(e);
    }
  }

  const body = el('div', 'playlist-body', previous, stage, next, side);
  const dialog = openModal('Playlist', [body], { className: 'playlist', closeOutside: false, onClose: () => { asked++; stopWatching(); void removePlayerRules(); onClose(); } });
  dialog.querySelector('.modal-header h2')!.after(modes);
  dialog.addEventListener('keydown', (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
    if (event.key === 'ArrowLeft') go(current - 1);
    if (event.key === 'ArrowRight') go(current + 1);
  });
  refill();
  if (!asked) void show();
}
