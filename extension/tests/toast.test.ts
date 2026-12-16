// @vitest-environment jsdom
// Message de confirmation en haut à droite (spec docs/specs/interface.md CA-39).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { report } from '../src/lib/toast';

afterEach(() => vi.useRealTimers());
const target = () => document.body.appendChild(document.createElement('p'));

describe('CA-39 : confirmation en fenêtre volante, fermée seule ou par sa croix', () => {
  it('succès : message avec une croix, puis disparition automatique', () => {
    vi.useFakeTimers();
    const box = target();
    report(box, 'Article supprimé.', 'ok');
    expect([box.textContent, box.querySelector('.toast .toast-close') !== null]).toEqual(['Article supprimé.', true]);
    vi.advanceTimersByTime(7000);
    expect(box.textContent).toBe('');
  });
  it('la croix ferme ; un nouveau message remplace le précédent', () => {
    const first = target();
    const second = target();
    report(first, 'Un.', 'ok');
    report(second, 'Deux.', 'ok');
    expect(document.querySelectorAll('.toast')).toHaveLength(1);
    second.querySelector<HTMLButtonElement>('.toast-close')!.click();
    expect(second.textContent).toBe('');
  });
  it('erreur : reste dans la page, sans fenêtre', () => {
    const box = target();
    report(box, 'Refusé.', 'error');
    expect([box.textContent, box.querySelector('.toast'), box.className]).toEqual(['Refusé.', null, 'error']);
  });
  it('la barre de temps dure exactement jusqu’à la fermeture, avec ou sans bouton', () => {
    vi.useFakeTimers();
    for (const extra of [[], [document.createElement('button')]]) {
      const box = target();
      report(box, 'Fait.', 'ok', ...extra);
      const ms = parseInt(box.querySelector<HTMLElement>('.toast')!.style.getPropertyValue('--toast-time'), 10);
      vi.advanceTimersByTime(ms - 1);
      expect(box.querySelector('.toast')).not.toBeNull();
      vi.advanceTimersByTime(1);
      expect(box.querySelector('.toast')).toBeNull();
    }
  });
});
