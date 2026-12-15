// Page Administration (spec docs/specs/admin.md, CA-14 et CA-15). Tout texte venant de l'API passe par textContent.
import {
  addBlockedDomain, adminErrorMessage, deleteUser, getStats, listBlockedDomains, listUsers, removeBlockedDomain,
  type AdminStats, type AdminUser, type BlockedDomain,
} from '../lib/admin';
import type { User } from '../lib/auth';
import { $, el } from '../lib/dom';
import { mountShell } from '../lib/shell';

type Kind = 'ok' | 'error' | 'muted';
function say(id: string, message = '', kind: Kind = 'error'): void {
  const element = $(id);
  element.textContent = message;
  element.className = kind;
}

const STATS: [keyof AdminStats, string][] = [
  ['users', 'Utilisateurs'], ['admins', 'Administrateurs'], ['cards', 'Articles'],
  ['summaries', 'Résumés'], ['courses', 'Cours'], ['blocked_domains', 'Domaines interdits'],
];
const date = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' });

function button(label: string, className: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', className, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

async function refreshStats(): Promise<void> {
  const stats = await getStats();
  $('stats').replaceChildren(...STATS.map(([key, label]) => el('div', '', el('dt', 'muted', label), el('dd', '', String(stats[key])))));
}

/** Suppression en deux temps : « Supprimer », puis « Confirmer » ou « Annuler ». */
function userActions(user: AdminUser): HTMLElement {
  const cell = el('td', 'admin-actions');
  if (user.is_admin) {
    cell.append(el('span', 'badge', 'Admin'));
    return cell;
  }
  const ask = () => cell.replaceChildren(el('div', 'pair',
    button('Confirmer la suppression', 'danger-confirm', () => void remove()),
    button('Annuler', '', reset),
  ));
  const reset = () => cell.replaceChildren(button('Supprimer', 'danger', ask));
  const remove = async () => {
    cell.querySelectorAll('button').forEach((b) => (b.disabled = true));
    say('users-status');
    try {
      await deleteUser(user.id);
      say('users-status', `Compte de ${user.first_name} ${user.last_name} supprimé.`, 'ok');
      await Promise.all([refreshUsers(), refreshStats()]);
    } catch (e) {
      say('users-status', adminErrorMessage(e));
      reset();
    }
  };
  reset();
  return cell;
}

async function refreshUsers(): Promise<void> {
  const users = await listUsers();
  $('users').replaceChildren(...users.map((user) => {
    const row = el('tr', '',
      el('td', '', `${user.first_name} ${user.last_name}`),
      el('td', '', user.email),
      el('td', '', date.format(new Date(user.created_at))),
      el('td', '', String(user.card_count)),
      el('td', '', String(user.generation_count)),
      userActions(user));
    row.dataset.userId = String(user.id);
    return row;
  }));
}

function domainItem({ domain, reason }: BlockedDomain): HTMLElement {
  const remove = button('Retirer', 'danger', () => void (async () => {
    remove.disabled = true;
    say('domains-status');
    try {
      await removeBlockedDomain(domain);
      say('domains-status', `${domain} n'est plus interdit.`, 'ok');
      await Promise.all([refreshDomains(), refreshStats()]);
    } catch (e) {
      remove.disabled = false;
      say('domains-status', adminErrorMessage(e));
    }
  })());
  remove.setAttribute('aria-label', `Retirer ${domain}`);
  const item = el('li', '', el('div', '', el('strong', '', domain), el('span', 'muted', reason)), remove);
  item.dataset.domain = domain;
  return item;
}

async function refreshDomains(): Promise<void> {
  const domains = await listBlockedDomains();
  $('domains').replaceChildren(...domains.map(domainItem));
  if (domains.length === 0) $('domains').append(el('li', 'muted', 'Aucun domaine interdit.'));
}

const domainForm = $<HTMLFormElement>('domain-form');
domainForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const submit = domainForm.querySelector('button')!;
  submit.disabled = true;
  say('domains-status');
  void (async () => {
    try {
      const added = await addBlockedDomain($<HTMLInputElement>('domain-name').value, $<HTMLInputElement>('domain-reason').value);
      domainForm.reset();
      say('domains-status', `${added.domain} est maintenant interdit.`, 'ok');
      await Promise.all([refreshDomains(), refreshStats()]);
    } catch (e) {
      say('domains-status', adminErrorMessage(e));
    } finally {
      submit.disabled = false;
    }
  })();
});

async function show(user: User | null): Promise<void> {
  const isAdmin = user?.is_admin === true;
  $('logged-out').hidden = user !== null;
  $('forbidden').hidden = user === null || isAdmin;
  $('content').hidden = !isAdmin;
  if (!isAdmin) return;
  try {
    await Promise.all([refreshStats(), refreshUsers(), refreshDomains()]);
  } catch (e) {
    // Rétrogradé entre-temps : l'API répond 403, la page se referme
    $('content').hidden = true;
    say('status', adminErrorMessage(e));
  }
}

await mountShell((user) => void show(user));
