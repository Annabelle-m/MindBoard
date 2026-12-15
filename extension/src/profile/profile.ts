// Mon profil (B-12, CA-15) : informations du compte, en lecture seule.
import { $ } from '../lib/dom';
import { initials, mountShell } from '../lib/shell';

await mountShell((user) => {
  $('logged-out').hidden = user !== null;
  $('content').hidden = user === null;
  if (!user) return;
  $('profile-avatar').textContent = initials(user);
  $('profile-first-name').textContent = user.first_name;
  $('profile-last-name').textContent = user.last_name;
  $('profile-email').textContent = user.email;
  $('profile-since').textContent = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' }).format(new Date(user.created_at));
});
