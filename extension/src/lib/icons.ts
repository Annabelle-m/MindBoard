// Icônes de l'interface : tracés SVG sur une grille de 24 × 24, dessinés au trait.
const ICONS = {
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
  pencil: 'M4 20l1-4.5L16.5 4l3.5 3.5L8.5 19zM14 6.5l3.5 3.5',
  close: 'M6 6l12 12M18 6L6 18',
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

const CATEGORY_ICONS: [RegExp, IconName][] = [
  [/(^|\P{L})(dev|développement|code|programmation|web|front|back|javascript|python)(\P{L}|$)/iu, 'code'],
  [/(^|\P{L})(ia|ai|data|données|llm|intelligence artificielle)(\P{L}|$)/iu, 'chip'],
  [/sécurité/iu, 'shield'],
];

/** Une catégorie n'a pas d'icône en base : on la déduit de son nom, et un dossier convient à toutes les autres. */
export function categoryIcon(name: string): IconName {
  return CATEGORY_ICONS.find(([pattern]) => pattern.test(name))?.[1] ?? 'folder';
}
