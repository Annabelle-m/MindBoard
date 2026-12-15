// Navigation latérale commune à toutes les pages sauf le popup (B-12, spec docs/specs/interface.md, CA-1).
import { mountAddArticle } from './add-article';
import { api, ApiError } from './api';
import { logout, type User } from './auth';
import { boardErrorMessage } from './board';
import { $, el, link, say } from './dom';
import { fillIcons, icon, type IconName } from './icons';
import { getToken, onTokenChange } from './storage';

const PAGES: { href: string; label: string; icon: IconName }[] = [
  { href: 'home.html', label: 'Accueil', icon: 'home' },
  { href: 'library.html', label: 'Bibliothèque', icon: 'bookmark' },
  { href: 'whiteboard.html', label: 'Whiteboard', icon: 'board' },
  { href: 'options.html', label: 'Paramètres', icon: 'settings' },
];

const isCurrent = (href: string) => location.pathname.endsWith(`/${href}`);
export const initials = (user: User) => (user.first_name.charAt(0) + user.last_name.charAt(0)).toUpperCase();

function navLink({ href, label, icon: name }: (typeof PAGES)[number]): HTMLElement {
  const a = link(href, 'nav-item', icon(name), el('span', 'label', label));
  a.title = label; // seul repère visible quand la navigation est réduite à ses icônes
  if (isCurrent(href)) a.setAttribute('aria-current', 'page');
  return el('li', '', a);
}

function accountBlock(user: User): HTMLElement[] {
  const name = `${user.first_name} ${user.last_name}`;
  const avatar = el('span', 'avatar', initials(user));
  avatar.setAttribute('aria-hidden', 'true');
  const account = link('profile.html', 'account', avatar,
    el('div', 'label', el('strong', '', name), el('span', 'muted', user.email)), icon('chevron'));
  account.title = `Mon profil : ${name} (${user.email})`;
  if (isCurrent('profile.html')) account.setAttribute('aria-current', 'page');
  const button = el('button', 'logout', icon('logout'), el('span', 'label', 'Déconnexion'));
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
  fillIcons();
  mountAddArticle();
  const account = el('div', 'nav-account');
  $('app-nav').replaceChildren(
    link('home.html', 'brand', icon('logo'), el('span', 'label', 'MindBoard')),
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
