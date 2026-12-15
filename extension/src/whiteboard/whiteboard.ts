// Whiteboard : affichage des cartes à venir (B-05). Pour l'instant, seul l'état connecté / déconnecté.
import { getToken, onTokenChange } from '../lib/storage';

const loggedOut = document.getElementById('logged-out')!;
const board = document.getElementById('board')!;

function render(token: string | null): void {
  loggedOut.hidden = token !== null;
  board.hidden = token === null;
}

onTokenChange(render);
render(await getToken());
