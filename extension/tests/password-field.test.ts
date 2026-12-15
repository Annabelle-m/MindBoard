// @vitest-environment jsdom
// Bouton œil des champs de mot de passe (B-13). Spec : docs/specs/interface.md, CA-20.
import { beforeEach, describe, expect, it } from 'vitest';
import { mountPasswordToggles } from '../src/lib/password-field';

const field = () => document.getElementById('pw') as HTMLInputElement;
const toggle = () => document.querySelector<HTMLButtonElement>('.toggle-password')!;

beforeEach(() => {
  document.body.innerHTML = `<form id="form">
    <label for="pw">Mot de passe</label><input id="pw" name="password" type="password" value="secret-1234">
    <input id="name" name="name" type="text" value="Ana">
  </form>`;
});

describe('CA-20 : bouton œil', () => {
  it('est ajouté à côté de chaque champ de mot de passe, et seulement à ceux-là', () => {
    mountPasswordToggles();
    expect(document.querySelectorAll('.toggle-password')).toHaveLength(1);
    expect(field().parentElement?.classList.contains('password-field')).toBe(true);
    expect(field().nextElementSibling).toBe(toggle());
    expect(document.getElementById('name')?.closest('.password-field')).toBeNull();
  });

  it('le champ est masqué par défaut et le bouton annonce son action', () => {
    mountPasswordToggles();
    expect(field().type).toBe('password');
    expect(toggle().type).toBe('button');
    expect(toggle().getAttribute('aria-label')).toBe('Afficher le mot de passe');
    expect(toggle().getAttribute('aria-pressed')).toBe('false');
  });

  it('un clic affiche le mot de passe, un second le masque', () => {
    mountPasswordToggles();
    toggle().click();
    expect(field().type).toBe('text');
    expect(toggle().getAttribute('aria-label')).toBe('Masquer le mot de passe');
    expect(toggle().getAttribute('aria-pressed')).toBe('true');
    toggle().click();
    expect(field().type).toBe('password');
    expect(toggle().getAttribute('aria-label')).toBe('Afficher le mot de passe');
    expect(toggle().getAttribute('aria-pressed')).toBe('false');
  });

  it('garde le même champ, sa valeur et son identifiant', () => {
    const before = field();
    mountPasswordToggles();
    toggle().click();
    expect(field()).toBe(before);
    expect(field().value).toBe('secret-1234');
    expect(new FormData(document.getElementById('form') as HTMLFormElement).get('password')).toBe('secret-1234');
  });

  it('ne double pas le bouton si on l’appelle deux fois', () => {
    mountPasswordToggles();
    mountPasswordToggles();
    expect(document.querySelectorAll('.toggle-password')).toHaveLength(1);
  });

  it('se remasque à l’envoi du formulaire et à sa réinitialisation', () => {
    mountPasswordToggles();
    for (const event of ['submit', 'reset']) {
      toggle().click();
      expect(field().type).toBe('text');
      document.getElementById('form')!.dispatchEvent(new Event(event, { cancelable: true }));
      expect(field().type).toBe('password');
      expect(toggle().getAttribute('aria-pressed')).toBe('false');
    }
  });

  it('un champ ajouté plus tard reçoit son bouton au prochain appel', () => {
    mountPasswordToggles();
    document.getElementById('form')!.insertAdjacentHTML('beforeend', '<input id="late" type="password">');
    mountPasswordToggles();
    expect(document.querySelectorAll('.toggle-password')).toHaveLength(2);
  });
});
