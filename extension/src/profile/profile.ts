// Mon profil (B-12 CA-15, B-13 CA-16 à CA-19) : informations modifiables, mot de passe, suppression du compte.
import { renewRecoveryCode, type User } from '../lib/auth';
import { $ } from '../lib/dom';
import { mountPasswordToggles } from '../lib/password-field';
import { changePassword, deleteAccount, profileErrorMessage, updateProfile } from '../lib/profile';
import { showPreferences } from './preferences';
import { showRecoveryCode } from '../lib/recovery-code';
import { announceUserUpdated, initials, mountShell } from '../lib/shell';

mountPasswordToggles();
const input = (id: string) => $<HTMLInputElement>(id);
const profileForm = $<HTMLFormElement>('profile-form');
const passwordForm = $<HTMLFormElement>('password-form');
const passwordDialog = $<HTMLDialogElement>('password-dialog');
const deleteForm = $<HTMLFormElement>('delete-form');
const deleteDialog = $<HTMLDialogElement>('delete-dialog');
const passwordRow = $('profile-password-row');
const recoveryForm = $<HTMLFormElement>('recovery-form');
const recoveryDialog = $<HTMLDialogElement>('recovery-dialog');
const recoveryPanel = $('recovery-panel');
const currentPassword = input('profile-current-password');

let current: User | null = null;
let deleted = false;

type Kind = 'ok' | 'error' | 'muted';
function say(id: string, message = '', kind: Kind = 'error'): void {
  const element = $(id);
  element.textContent = message; // textContent : jamais de HTML venant de l'API
  element.className = kind;
}

/** Désactive les boutons du formulaire pendant l'appel : un double clic n'envoie rien de plus. */
async function busy(form: HTMLFormElement, run: () => Promise<void>): Promise<void> {
  // form.elements : aussi les boutons placés hors du formulaire, reliés par l'attribut form
  const buttons = [...form.elements].filter((e) => e instanceof HTMLButtonElement);
  buttons.forEach((b) => (b.disabled = true));
  try {
    await run();
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}

const emailChanged = () => current !== null && input('profile-email').value.trim().toLowerCase() !== current.email;

/** Le mot de passe actuel n'est demandé que si l'email change (CA-16). */
function syncPasswordRow(): void {
  passwordRow.hidden = !emailChanged();
  currentPassword.required = emailChanged();
  if (passwordRow.hidden) currentPassword.value = '';
}

function fill(user: User): void {
  current = user;
  $('profile-avatar').textContent = initials(user);
  input('profile-first-name').value = user.first_name;
  input('profile-last-name').value = user.last_name;
  input('profile-email').value = user.email;
  $('profile-since').textContent = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' }).format(new Date(user.created_at));
  syncPasswordRow();
  showRecoveryState(user.has_recovery_code !== false); // absent : API antérieure à A-11
}

function showRecoveryState(hasCode: boolean): void {
  input('recovery-state').value = hasCode ? 'Code enregistré (jamais réaffiché)' : 'Aucun code : générez-en un';
}

input('profile-email').addEventListener('input', syncPasswordRow);

$('profile-cancel').addEventListener('click', () => {
  if (current) fill(current);
  say('profile-status');
});

profileForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!current) return;
  const changes: Parameters<typeof updateProfile>[0] = {};
  const firstName = input('profile-first-name').value.trim();
  const lastName = input('profile-last-name').value.trim();
  if (firstName !== current.first_name) changes.first_name = firstName;
  if (lastName !== current.last_name) changes.last_name = lastName;
  if (emailChanged()) {
    changes.email = input('profile-email').value.trim();
    changes.current_password = currentPassword.value;
  }
  if (Object.keys(changes).length === 0) return say('profile-status', 'Aucune modification à enregistrer.', 'muted');

  void busy(profileForm, async () => {
    say('profile-status');
    try {
      const user = await updateProfile(changes);
      fill(user);
      announceUserUpdated(user);
      say('profile-status', 'Modifications enregistrées.', 'ok');
    } catch (e) {
      say('profile-status', profileErrorMessage(e));
    }
  });
});

// Le mot de passe n'est jamais connu de la page : elle montre des points, et une fenêtre permet de le changer (CA-18).
$('password-open').addEventListener('click', () => {
  say('profile-status');
  passwordDialog.showModal();
  input('password-current').focus();
});
// « Annuler », Échap, succès ou fin de session : rien ne reste saisi
function clearPassword(): void {
  passwordForm.reset();
  say('password-status');
}
function closePassword(): void {
  clearPassword(); // sans attendre l'événement « close », envoyé un peu plus tard
  passwordDialog.close();
}
$('password-cancel').addEventListener('click', closePassword);
passwordDialog.addEventListener('close', clearPassword);

passwordForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const next = input('password-new').value;
  if (next !== input('password-confirm').value) {
    return say('password-status', 'La confirmation ne correspond pas au nouveau mot de passe');
  }
  void busy(passwordForm, async () => {
    say('password-status');
    try {
      await changePassword(input('password-current').value, next);
      closePassword();
      say('profile-status', 'Mot de passe modifié.', 'ok');
    } catch (e) {
      say('password-status', profileErrorMessage(e));
    }
  });
});

// Code de récupération (auth CA-34) : mot de passe redemandé, puis code montré une seule fois
$('recovery-open').addEventListener('click', () => {
  say('profile-status');
  recoveryDialog.showModal();
  input('recovery-password').focus();
});
function clearRecovery(): void {
  recoveryForm.reset();
  recoveryForm.hidden = false;
  recoveryPanel.hidden = true;
  recoveryPanel.replaceChildren(); // le code ne reste pas dans la page
  say('recovery-status');
}
$('recovery-cancel').addEventListener('click', () => {
  clearRecovery();
  recoveryDialog.close();
});
recoveryDialog.addEventListener('close', clearRecovery);

recoveryForm.addEventListener('submit', (event) => {
  event.preventDefault();
  void busy(recoveryForm, async () => {
    say('recovery-status');
    try {
      const code = await renewRecoveryCode(input('recovery-password').value);
      if (current) current = { ...current, has_recovery_code: true };
      showRecoveryState(true);
      recoveryForm.hidden = true;
      recoveryPanel.hidden = false;
      showRecoveryCode(recoveryPanel, code,
        "Notez ce code et gardez-le en lieu sûr. Il remplace l'ancien et ne sera plus affiché.",
        () => recoveryDialog.close(), "J'ai noté mon code");
    } catch (e) {
      say('recovery-status', profileErrorMessage(e));
    }
  });
});

$('delete-open').addEventListener('click', () => {
  deleteDialog.showModal();
  input('delete-password').focus();
});
// « Non », Échap ou fin de session : rien ne reste saisi
function clearDelete(): void {
  deleteForm.reset();
  say('delete-status');
}
$('delete-cancel').addEventListener('click', () => {
  clearDelete(); // sans attendre l'événement « close », envoyé un peu plus tard
  deleteDialog.close();
});
deleteDialog.addEventListener('close', clearDelete);

deleteForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!current) return;
  const { id } = current;
  void busy(deleteForm, async () => {
    say('delete-status');
    // Avant l'appel : le jeton disparaît pendant deleteAccount, et la page doit déjà savoir pourquoi
    deleted = true;
    try {
      await deleteAccount(id, input('delete-password').value);
    } catch (e) {
      deleted = false;
      say('delete-status', profileErrorMessage(e));
    }
  });
});

await mountShell((user) => {
  $('logged-out').hidden = user !== null;
  $('content').hidden = user === null;
  if (user) {
    fill(user);
    void showPreferences();
    return;
  }
  current = null;
  passwordDialog.close();
  recoveryDialog.close();
  deleteDialog.close();
  $('logged-out').textContent = deleted
    ? 'Votre compte a été supprimé. Toutes vos données ont été effacées.'
    : "Session absente ou expirée : connectez-vous depuis le popup de l'extension.";
});
