// Icônes de l'interface : tracés SVG sur une grille de 24 × 24, dessinés au trait.
const ICONS = {
  sun: 'M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z',
  home: 'M3.5 11L12 3.5l8.5 7.5V20.5h-6v-6h-5v6h-6z',
  bookmark: 'M6 3.5h12v17l-6-5-6 5z',
  board: 'M3.5 4.5h8v7h-8zM14.5 8.5h6v6h-6zM6.5 14.5h6v5h-6z',
  settings: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM10.3 3h3.4l.5 2.5 1.7.7 2.1-1.4 2.4 2.4-1.4 2.1.7 1.7 2.5.5v3.4l-2.5.5-.7 1.7 1.4 2.1-2.4 2.4-2.1-1.4-1.7.7-.5 2.5h-3.4l-.5-2.5-1.7-.7L6 20.6l-2.4-2.4L5 16.1l-.7-1.7-2.5-.5v-3.4l2.5-.5.7-1.7L3.6 6.2 6 3.8l2.1 1.4 1.7-.7z',
  logout: 'M13 4H5v16h8M10 12h11M17.5 8.5L21 12l-3.5 3.5',
  search: 'M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM15.7 15.7L21 21',
  plus: 'M12 4v16M4 12h16',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5.5l3.5 2',
  bolt: 'M13.5 2.5L5 13.5h6l-.5 8L19 10.5h-6z',
  check: 'M4.5 12.5l5 5 10-11',
  arrow: 'M4 12h16M14 6l6 6-6 6',
  chevron: 'M9 5l7 7-7 7',
  sliders: 'M3 8h11M18 8h3M3 16h3M10 16h11M16 5.5v5M8 13.5v5',
  calendar: 'M4 5.5h16v15H4zM4 10h16M8.5 3v4M15.5 3v4',
  list: 'M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01',
  tiles: 'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z',
  folder: 'M3 5.5h6.5l2 2.5H21v11.5H3z',
  code: 'M8 6.5L2.5 12 8 17.5M16 6.5l5.5 5.5-5.5 5.5M13.8 4l-3.6 16',
  chip: 'M6.5 6.5h11v11h-11zM10 10h4v4h-4zM9.5 3v3.5M14.5 3v3.5M9.5 17.5V21M14.5 17.5V21M3 9.5h3.5M3 14.5h3.5M17.5 9.5H21M17.5 14.5H21',
  shield: 'M12 2.5l8 3v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10v-6z',
  doc: 'M5.5 2.5h8.5l4.5 4.5v14.5h-13zM14 2.5V7h4.5M9 12h6M9 16h6',
  book: 'M12 6c-2-1.7-5-2.2-9-2v14.5c4-.2 7 .3 9 2 2-1.7 5-2.2 9-2V4c-4-.2-7 .3-9 2zM12 6v14.5',
  play: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM10 8.3v7.4l6-3.7z',
  chat: 'M3.5 4.5h17v12h-9l-5 4v-4h-3z',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff: 'M3 3l18 18M10.6 5.1A9.7 9.7 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.6 8.4 2 12 2 12s3.5 7 10 7c1.9 0 3.6-.5 5-1.3M9.9 9.9a3 3 0 0 0 4.2 4.2',
  sparkles: 'M10 4l1.9 5.1L17 11l-5.1 1.9L10 18l-1.9-5.1L3 11l5.1-1.9zM18.5 2.5v4M16.5 4.5h4M18.5 17v4M16.5 19h4',
  key: 'M14.5 14a5.5 5.5 0 1 0-5.2-3.7L3 16.6V21h4.4v-2.500h2.500V16l1.800-1.800a5.500 5.500 0 0 0 2.800-.2zM16 8h.01',
  trash: 'M4 6.5h16M9.5 6.5V4h5v2.5M6 6.5l1 14h10l1-14M10 10.5v6M14 10.5v6',
  pencil: 'M4 20l1-4.5L16.5 4l3.5 3.5L8.5 19zM14 6.5l3.5 3.5',
  close: 'M6 6l12 12M18 6L6 18',
  alert: 'M12 3.5l9.5 16.5h-19zM12 10v4.5M12 17.5h.01',
  robot: 'M5 8.5h14V19H5zM12 8.5v-4M12 4h.01M9 13h.01M15 13h.01M9.5 16h5M2.5 12v3.5M21.5 12v3.5',
  database: 'M4.5 6c0-1.7 3.4-3 7.5-3s7.5 1.3 7.5 3-3.4 3-7.5 3-7.5-1.3-7.5-3zM4.5 6v12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3',
  bulb: 'M9 18h6M10 21h4M8.5 15c-2-1.5-3-3.5-3-5.5a6.5 6.5 0 0 1 13 0c0 2-1 4-3 5.5z',
  school: 'M12 4.5l10 5-10 5-10-5zM6 11.5V17c2 1.5 4 2 6 2s4-.5 6-2v-5.5M22 9.5V15',
  briefcase: 'M3 8h18v12H3zM9 8V4.5h6V8M3 13h18M12 12v2.5',
  money: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15 8.5a4.5 4.5 0 1 0 0 7M7 11h6M7 13.5h6',
  news: 'M3.5 5H17v14.5H6A2.5 2.5 0 0 1 3.5 17zM17 9h3.5v8a2.5 2.5 0 0 1-2.5 2.5h-1M6.5 8.5H14M6.5 12H14M6.5 15.5h5',
  rocket: 'M12 2.5c3.5 2.5 5 6 5 9.5v4H7v-4c0-3.5 1.5-7 5-9.5zM7 12l-3 4v3l3-2M17 12l3 4v3l-3-2M10 19v2.5M14 19v2.5M12 10h.01',
  flask: 'M9.5 3h5M10.5 3v6l-6 9.5c-.7 1.3 0 2.5 1.5 2.5h12c1.5 0 2.2-1.2 1.5-2.5l-6-9.5V3M7.5 15h9',
  heart: 'M12 20.5S3.5 15.5 3.5 9.5a4.5 4.5 0 0 1 8.5-2 4.5 4.5 0 0 1 8.5 2c0 6-8.5 11-8.5 11z',
  sport: 'M6.5 6.5v11M3.5 9v6M17.5 6.5v11M20.5 9v6M6.5 12h11',
  food: 'M6 3v6a2.5 2.5 0 0 0 5 0V3M8.5 3v18M17.5 21V3c-1.5 0-3 2-3 5s1 5 3 5',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3.5 6 3.5 9s-.5 6-3.5 9c-3-3-3.5-6-3.5-9S9 6 12 3z',
  leaf: 'M5 19C4 10 9 4.5 20 4c.5 11-5 16-13 15M5 21c1-5 4-8.5 9-11',
  palette: 'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2-.8-1.5 0-3 2-3H18a3 3 0 0 0 3-3c0-5.5-4-10-9-10zM7.5 11.5h.01M10.5 7.5h.01M15 8h.01',
  music: 'M9 18V5.5l11-2V16M9 18a2.75 2.75 0 1 1-5.5 0A2.75 2.75 0 0 1 9 18zM20 16a2.75 2.75 0 1 1-5.5 0 2.75 2.75 0 0 1 5.5 0z',
  film: 'M3.5 5h17v14h-17zM8 5v14M16 5v14M3.5 9.7H8M3.5 14.3H8M16 9.7h4.5M16 14.3h4.5',
  game: 'M7 7.5h10a5 5 0 0 1 4.5 7l-1 2.5c-.8 1.6-2.7 1.5-3.7.2L15 15H9l-1.8 2.2c-1 1.3-2.9 1.4-3.7-.2l-1-2.5a5 5 0 0 1 4.5-7zM8 10v3M6.5 11.5h3M15.5 12h.01M17.5 10.5h.01',
  cart: 'M2.5 4H5l2.5 11.5h11L21 7.5H6M9 20h.01M17 20h.01',
  car: 'M3 16.5v-4l2-6h14l2 6v4zM3 12.5h18M6.5 16.5V19M17.5 16.5V19',
  users: 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.5M18 14.5c2.2.8 3.5 2.7 3.5 5.5',
  rss: 'M5 19h.01M5 11.5a7.5 7.5 0 0 1 7.5 7.5M5 5a14 14 0 0 1 14 14',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.9l-5.3 2.8 1.1-5.9-4.3-4.1 5.9-.8z',
  plug: 'M9 3v5M15 3v5M6 8h12v3.5a6 6 0 0 1-12 0zM12 17.5V21',
} as const;
export type IconName = keyof typeof ICONS;

export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

/** Dans le HTML, <span data-icon="search"></span> reçoit son dessin au chargement. */
export function fillIcons(): void {
  for (const element of document.querySelectorAll<HTMLElement>('[data-icon]')) element.replaceChildren(icon(element.dataset.icon as IconName));
}

/** Icônes proposées pour une catégorie, avec leur nom lisible. */
export const CATEGORY_GALLERY: Partial<Record<IconName, string>> = {
  folder: 'Dossier', robot: 'Robot (IA)', chip: 'Puce', code: 'Code', database: 'Base de données', shield: 'Sécurité', globe: 'Monde',
  bulb: 'Idée', school: 'Études', book: 'Livre', flask: 'Science', rocket: 'Fusée', briefcase: 'Travail', money: 'Argent', news: 'Actualités',
  users: 'Personnes', heart: 'Santé', sport: 'Sport', food: 'Cuisine', leaf: 'Nature', palette: 'Art', music: 'Musique', film: 'Cinéma',
  game: 'Jeux', cart: 'Achats', car: 'Voiture', home: 'Maison',
};

/** Mots qui désignent une icône, sans accents ; « * » accepte la suite du mot. La première ligne qui correspond l'emporte. */
const CATEGORY_WORDS: [IconName, string][] = [
  ['shield', '*securite *security hacking pentest'],
  ['robot', 'ia ai llm* gpt* chatgpt claude robot* rag agent agents intelligence'],
  ['database', 'data database* donnee* bdd sql postgres* mysql'],
  ['code', 'dev* code program* web front* back* javascript typescript python java react logiciel* informatique'],
  ['money', 'argent finance* budget bourse banque crypto* invest* economie*'],
  ['briefcase', 'travail boulot emploi carriere job* business entreprise* projet* management'],
  ['rocket', 'startup* innovation* espace astronomie productivite'],
  ['school', 'cours ecole etude* universite formation* revision* examen* apprendre'],
  ['flask', 'science* chimie physique biologie recherche*'],
  ['heart', 'sante medecine bien-etre psycho* amour'],
  ['sport', 'sport* fitness muscu* foot* tennis running yoga'],
  ['food', 'cuisine recette* food restaurant* patisserie alimentation'],
  ['globe', 'voyage* tourisme monde langue* geographie international anglais'],
  ['leaf', 'nature ecologie environnement jardin* climat plante*'],
  ['palette', 'art arts design* graphisme dessin* peinture photo* ux ui creation'],
  ['music', 'musique* music podcast* audio concert*'],
  ['game', 'jeu jeux gaming game*'],
  ['film', 'film* cinema serie* video* youtube'],
  ['news', 'actu* news presse journal* politique veille'],
  ['cart', 'achat* shopping mode boutique*'],
  ['car', 'voiture* auto automobile* moto* transport*'],
  ['home', 'maison deco* bricolage immobilier'],
  ['users', 'famille amis social sociaux equipe* communaute*'],
  ['book', 'livre* lecture* litterature histoire philosophie'],
  ['bulb', 'idee* inspiration* astuce*'],
];
const CATEGORY_ICONS = CATEGORY_WORDS.map(([name, words]): [RegExp, IconName] => {
  const choices = words.split(' ').map((word) => word.replace(/\*/g, '[a-z]*')).join('|');
  return [new RegExp(`(^|[^a-z])(${choices})([^a-z]|$)`), name];
});

/** Icône automatique : déduite du nom de la catégorie. Un dossier convient à toutes les autres. */
export function categoryIcon(name: string): IconName {
  const plain = name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  return CATEGORY_ICONS.find(([pattern]) => pattern.test(plain))?.[1] ?? 'folder';
}
