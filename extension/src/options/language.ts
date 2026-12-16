// Encart « Langue des résumés et des cours » des paramètres (génération CA-36). Le choix est enregistré aussitôt.
import { boardErrorMessage } from '../lib/board';
import { $, el } from '../lib/dom';
import { getLanguage, LANGUAGES, languageName, setLanguage, type Language } from '../lib/language';

let saved: Language | null = null;

const radios = LANGUAGES.map(([value, label]) => {
  const radio = el('input');
  radio.type = 'radio';
  radio.name = 'language';
  radio.value = value;
  $('language-choices').append(el('label', '', radio, el('span', '', label)));
  radio.addEventListener('change', () => void choose(value));
  return radio;
});

function say(message: string, kind: 'ok' | 'error'): void {
  $('language-status').textContent = message;
  $('language-status').className = kind;
}

function show(language: Language | null): void {
  saved = language;
  for (const radio of radios) {
    radio.checked = radio.value === language;
    radio.disabled = false;
  }
}

export async function showLanguage(): Promise<void> {
  try {
    show(await getLanguage());
    say('', 'ok');
  } catch (e) {
    say(boardErrorMessage(e), 'error');
  }
}

async function choose(language: Language): Promise<void> {
  for (const radio of radios) radio.disabled = true;
  try {
    await setLanguage(language);
    show(language);
    say(`Les prochains résumés et cours seront écrits en ${languageName(language)}.`, 'ok');
  } catch (e) {
    show(saved); // revient au choix enregistré
    say(boardErrorMessage(e), 'error');
  }
}
