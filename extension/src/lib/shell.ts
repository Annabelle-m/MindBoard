// Navigation latérale commune à toutes les pages sauf le popup (B-12, spec docs/specs/interface.md, CA-1).
import { api, ApiError } from './api';
import { logout, type User } from './auth';
import { boardErrorMessage } from './board';
import { $, el, link, say } from './dom';
import { getToken, onTokenChange } from './storage';

/** Dessins des icônes : tracés SVG sur une grille de 24 × 24. */
const PAGES = [
  { href: 'home.html', label: 'Accueil', icon: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z' },
  { href: 'library.html', label: 'Bibliothèque', icon: 'M5 4v16M10 4v16M14 5l5 15' },
  { href: 'whiteboard.html', label: 'Whiteboard', icon: 'M4 5h7v6H4zM14 9h6v5h-6zM6 15h6v5H6z' },
  { href: 'options.html', label: 'Paramètres', icon: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4' },
];
const LOGOUT_ICON = 'M14 4H5v16h9M10 12h10M17 9l3 3-3 3';

function icon(path: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  shape.setAttribute('d', path);
  svg.append(shape);
  return svg;
}

function navLink({ href, label, icon: path }: (typeof PAGES)[number]): HTMLElement {
  const a = link(href, 'nav-item', icon(path), el('span', 'label', label));
  a.title = label; // seul repère visible quand la navigation est réduite à ses icônes
  if (location.pathname.endsWith(`/${href}`)) a.setAttribute('aria-current', 'page');
  return el('li', '', a);
}

function accountBlock(user: User): HTMLElement[] {
  const name = `${user.first_name} ${user.last_name}`;
  const avatar = el('span', 'avatar', (user.first_name.charAt(0) + user.last_name.charAt(0)).toUpperCase());
  avatar.setAttribute('aria-hidden', 'true');
  const account = el('div', 'account', avatar, el('div', 'label', el('strong', '', name), el('span', 'muted', user.email)));
  account.title = `${name} (${user.email})`;
  const button = el('button', 'nav-item logout', icon(LOGOUT_ICON), el('span', 'label', 'Déconnexion'));
  button.type = 'button';
  button.title = 'Déconnexion';
  button.addEventListener('click', () => void logout());
  return [account, button];
}

/**
 * Affiche la navigation, puis le compte connecté ; se met à jour à chaque connexion ou déconnexion.
 * `onSession` reçoit l'utilisateur, ou null sans jeton valide.
 */
export async function mountShell(onSession: (user: User | null) => void = () => {}): Promise<void> {
  const account = el('div', 'nav-account');
  $('app-nav').replaceChildren(
    link('home.html', 'brand', el('span', 'brand-mark', 'M'), el('span', 'label', 'MindBoard')),
    el('ul', 'nav-list', ...PAGES.map(navLink)), account);

  const render = async (token: string | null) => {
    let user: User | null = null;
    try {
      if (token) user = (await api<{ user: User }>('/me')).user;
    } catch (e) {
      // Seul un 401 déconnecte. Serveur injoignable ou en panne : on le dit, sans parler de session expirée
      if (!(e instanceof ApiError && e.status === 401)) return say(boardErrorMessage(e));
    }
    if (token !== (await getToken())) return; // connexion ou déconnexion entre-temps : un autre appel s'en charge
    account.replaceChildren(...(user ? accountBlock(user) : []));
    onSession(user);
  };
  onTokenChange((token) => void render(token));
  await render(await getToken());
}
