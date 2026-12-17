// Navigation latérale commune à toutes les pages sauf le popup (B-12, spec docs/specs/interface.md, CA-1).
import { mountAddArticle } from './add-article';
import { api, ApiError } from './api';
import { logout, type User } from './auth';
import { boardErrorMessage } from './board';
import { loadCategoryIcons } from './category-icons';
import { $, el, link, say } from './dom';
import { fillIcons, icon, type IconName } from './icons';
import { watchUserKeyWarning } from './llm-warning';
import { getToken, onTokenChange } from './storage';

type Page = { href: string; label: string; icon: IconName };
const PAGES: Page[] = [
  { href: 'home.html', label: 'Accueil', icon: 'home' },
  { href: 'library.html', label: 'Bibliothèque', icon: 'bookmark' },
  { href: 'favorites.html', label: 'Mes Favoris', icon: 'star' },
  { href: 'whiteboard.html', label: 'Whiteboard', icon: 'board' },
];
// Ajoutée à la liste principale pour un admin seulement (spec docs/specs/admin.md, CA-14). L'API refuse de toute façon un non-admin.
const ADMIN: Page = { href: 'admin.html', label: 'Administration', icon: 'shield' };
// En bas, juste au-dessus du compte. Visible sans session : la page contient l'adresse de l'API.
const SETTINGS: Page = { href: 'options.html', label: 'Paramètres', icon: 'settings' };

const USER_UPDATED = 'mindboard:user-updated';
/** À appeler quand le compte change (profil modifié) : la navigation affiche le nouveau nom. */
export function announceUserUpdated(user: User): void {
  window.dispatchEvent(new CustomEvent(USER_UPDATED, { detail: user }));
}

/** Vrai après un clic sur « Déconnexion » : la page s'en va, elle ne doit pas se recharger. */
let leaving = false;
export const isLeaving = () => leaving;

/** La page a quelque chose à dire après la perte du jeton (compte supprimé, B-13 CA-19) : elle ne part pas. */
let staying = false;
export const stayOnLogout = (value: boolean) => { staying = value; };

const isCurrent = (href: string) => location.pathname.endsWith(`/${href}`);
export const initials = (user: User) => (user.first_name.charAt(0) + user.last_name.charAt(0)).toUpperCase();

function navLink({ href, label, icon: name }: Page): HTMLElement {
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
  button.addEventListener('click', async () => {
    leaving = true;
    await logout();
    location.replace('login.html'); // auth CA-24
  });
  return [account, button];
}

/**
 * Affiche la navigation, puis le compte connecté ; se met à jour à chaque connexion ou déconnexion.
 * `onSession` reçoit l'utilisateur, ou null sans jeton valide.
 */
export async function mountShell(onSession: (user: User | null) => void = () => {}): Promise<void> {
  fillIcons();
  mountAddArticle();
  watchUserKeyWarning();
  const logo = el('img', 'logo');
  logo.src = 'icons/icon-128.png';
  logo.alt = ''; // décoratif : le nom est écrit à côté
  const session = el('div', 'nav-session'); // compte et déconnexion, seulement avec une session
  const pages = el('ul', 'nav-list', ...PAGES.map(navLink));
  const adminLink = navLink(ADMIN);
  $('app-nav').replaceChildren(
    link('home.html', 'brand', logo, el('span', 'label', 'MindBoard')),
    pages,
    el('div', 'nav-account', el('ul', 'nav-list nav-settings', navLink(SETTINGS)), session));
  window.addEventListener(USER_UPDATED, (event) => session.replaceChildren(...accountBlock((event as CustomEvent<User>).detail)));

  const render = async (token: string | null) => {
    let user: User | null = null;
    try {
      if (token) user = (await api<{ user: User }>('/me')).user;
    } catch (e) {
      // Seul un 401 déconnecte. Serveur injoignable ou en panne : on le dit, sans parler de session expirée
      if (!(e instanceof ApiError && e.status === 401)) return say(boardErrorMessage(e));
    }
    if (user) await loadCategoryIcons(user.id); // avant d'afficher la page
    if (token !== (await getToken())) return; // connexion ou déconnexion entre-temps : un autre appel s'en charge
    session.replaceChildren(...(user ? accountBlock(user) : []));
    if (user?.is_admin) pages.append(adminLink);
    else adminLink.remove();
    onSession(user);
  };
  // Déconnexion faite ailleurs (popup, autre onglet, session refusée) : la page suit vers l'écran de connexion (auth CA-24)
  onTokenChange((token) => {
    void render(token);
    // Les paramètres restent affichés : ils servent aussi sans session (adresse de l'API)
    if (token || leaving || staying || isCurrent(SETTINGS.href)) return;
    leaving = true;
    location.replace('login.html');
  });
  await render(await getToken());
}
