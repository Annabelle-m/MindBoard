// Encart « Mes centres d'intérêt » des paramètres (A-09, spec docs/specs/recommandations.md, CA-13).
import { report } from '../lib/toast';
import { askDelete } from '../lib/confirm';
import { $, el } from '../lib/dom';
import { icon } from '../lib/icons';
import { addPreference, deletePreference, FREQUENCIES, listPreferences, preferenceErrorMessage, setFrequency, type Frequency, type Preference } from '../lib/preferences';

const form = $<HTMLFormElement>('interest-form');
const nameInput = $<HTMLInputElement>('interest-name');
const frequencySelect = $<HTMLSelectElement>('interest-frequency');
const options = (chosen: Frequency) => FREQUENCIES.map(([value, label]) => new Option(label, value, false, value === chosen));
frequencySelect.replaceChildren(...options('weekly'));

function say(message = '', kind: 'ok' | 'error' = 'error'): void {
  report($('interest-status'), message, kind);
}

/** Relit la liste. `message` décrit ce qui vient d'être fait. */
export async function showPreferences(message = ''): Promise<void> {
  try {
    const preferences = await listPreferences();
    $('interest-list').replaceChildren(...preferences.map(row));
    $('interest-empty').hidden = preferences.length > 0;
    say(message, 'ok');
  } catch (e) {
    say(preferenceErrorMessage(e));
  }
}

function row(preference: Preference): HTMLLIElement {
  const select = el('select', '', ...options(preference.frequency));
  select.setAttribute('aria-label', `Fréquence de « ${preference.name} »`);
  select.addEventListener('change', () => void run(select, () => setFrequency(preference.id, select.value as Frequency), 'Fréquence enregistrée.'));
  const remove = el('button', 'icon-button danger', icon('trash'));
  remove.type = 'button';
  remove.title = 'Supprimer';
  remove.setAttribute('aria-label', `Supprimer « ${preference.name} »`);
  remove.addEventListener('click', async () => {
    if (await askDelete(`Supprimer « ${preference.name} » ?`, 'Ses propositions disparaissent aussi.')) void run(remove, () => deletePreference(preference.id), `« ${preference.name} » supprimé.`);
  });
  const item = el('li', '', el('span', 'name', preference.name), el('div', 'select', select), remove);
  item.dataset.id = String(preference.id);
  return item;
}

async function run(control: HTMLButtonElement | HTMLSelectElement, action: () => Promise<unknown>, done: string): Promise<boolean> {
  control.disabled = true;
  try {
    await action();
    await showPreferences(done);
    return true;
  } catch (e) {
    say(preferenceErrorMessage(e));
    return false;
  } finally {
    control.disabled = false;
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const submit = form.querySelector('button')!;
  if (submit.disabled) return;
  const name = nameInput.value.trim();
  if (await run(submit, () => addPreference(name, frequencySelect.value as Frequency), `« ${name} » ajouté à vos centres d'intérêt.`)) nameInput.value = '';
  nameInput.focus();
});
