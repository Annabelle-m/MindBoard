// Page de connexion (auth CA-24) : « Déconnexion » y mène depuis toutes les pages. Une fois connecté, elle ouvre l'accueil.
import { mountAuthForms } from '../lib/auth-forms';
import { say } from '../lib/dom';
import { mountPasswordToggles } from '../lib/password-field';
import { getToken, onTokenChange } from '../lib/storage';

const goHome = (token: string | null) => { if (token) location.replace('home.html'); };

mountPasswordToggles();
mountAuthForms((message) => say(message));
onTokenChange(goHome); // connexion ici, ou depuis le popup
goHome(await getToken());
