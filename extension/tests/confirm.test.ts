// @vitest-environment jsdom
// Fenêtre de confirmation d'une suppression (spec docs/specs/interface.md CA-38).
import { beforeAll, describe, expect, it } from 'vitest';
import { askDelete } from '../src/lib/confirm';

beforeAll(() => {
  // jsdom ne sait pas ouvrir un <dialog>
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
});

const click = (selector: string) => document.querySelector<HTMLButtonElement>(`.confirm-dialog ${selector}`)!.click();

describe('CA-38 : toute suppression est confirmée dans une fenêtre', () => {
  it('titre et conséquence affichés en texte', async () => {
    const answer = askDelete('Supprimer « <b>A</b> » ?', 'Les cours sont conservés.');
    const dialog = document.querySelector('.confirm-dialog')!;
    expect([dialog.querySelector('h2')!.textContent, dialog.querySelector('p')!.textContent, dialog.querySelector('b')])
      .toEqual(['Supprimer « <b>A</b> » ?', 'Les cours sont conservés.', null]);
    click('.confirm-cancel');
    expect(await answer).toBe(false);
  });
  it('« Supprimer » confirme, « Annuler » non, et la fenêtre disparaît', async () => {
    const yes = askDelete('Supprimer ?');
    click('.danger-confirm');
    expect(await yes).toBe(true);
    expect(document.querySelector('.confirm-dialog')).toBeNull();
  });
});
