// Formulaires de connexion, d'inscription et de mot de passe oublié, communs au popup et à login.html
// (mêmes identifiants dans les deux pages). Spec docs/specs/auth.md, CA-9 à CA-11 et CA-32 à CA-35.
import { authErrorMessage, login, register, resetPassword, type User } from './auth';
import { $ } from './dom';
import { showRecoveryCode } from './recovery-code';

const text = (data: FormData, name: string) => String(data.get(name) ?? '');

type View = 'login' | 'register' | 'forgot' | 'code';

/** Branche les formulaires. Renvoie la fonction qui choisit lequel est affiché (inscription ou connexion). */
export function mountAuthForms(say: (message?: string) => void, onUser: (user: User) => void = () => {}): (showRegister: boolean) => void {
  const loginForm = $<HTMLFormElement>('login-form');
  const registerForm = $<HTMLFormElement>('register-form');
  const forgotForm = $<HTMLFormElement>('forgot-form');
  const codePanel = $('recovery-panel');

  const show = (view: View) => {
    loginForm.hidden = view !== 'login';
    registerForm.hidden = view !== 'register';
    forgotForm.hidden = view !== 'forgot';
    codePanel.hidden = view !== 'code';
    say();
  };

  /** Désactive le formulaire pendant l'appel : un double clic n'envoie rien de plus. */
  async function submit(form: HTMLFormElement, action: (data: FormData) => Promise<void>): Promise<void> {
    const buttons = form.querySelectorAll('button');
    buttons.forEach((b) => (b.disabled = true));
    say();
    try {
      await action(new FormData(form));
      form.reset();
    } catch (e) {
      say(authErrorMessage(e));
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  }

  /**
   * Montre le code de récupération, puis connecte l'utilisateur quand il confirme l'avoir noté (CA-32, CA-33).
   * Le jeton n'est enregistré qu'à ce moment : sinon la page de connexion partirait aussitôt vers l'accueil.
   */
  function showCodeThenLogin(code: string, email: string, password: string, intro: string): void {
    show('code');
    showRecoveryCode(codePanel, code, intro, async () => {
      say();
      try {
        onUser(await login(email, password));
      } catch (e) {
        show('login');
        say(authErrorMessage(e));
      }
    });
  }

  loginForm.addEventListener('submit', (event) => {
    event.preventDefault();
    void submit(loginForm, async (d) => onUser(await login(text(d, 'email'), text(d, 'password'))));
  });

  registerForm.addEventListener('submit', (event) => {
    event.preventDefault();
    void submit(registerForm, async (d) => {
      const fields = {
        first_name: text(d, 'first_name'),
        last_name: text(d, 'last_name'),
        email: text(d, 'email'),
        password: text(d, 'password'),
      };
      const code = await register(fields);
      showCodeThenLogin(code, fields.email, fields.password,
        'Votre compte est créé. Notez ce code de récupération : il vous permettra de choisir un nouveau mot de passe si vous oubliez le vôtre. Il ne sera plus affiché.');
    });
  });

  forgotForm.addEventListener('submit', (event) => {
    event.preventDefault();
    void submit(forgotForm, async (d) => {
      const email = text(d, 'email');
      const password = text(d, 'new_password');
      const code = await resetPassword(email, text(d, 'recovery_code'), password);
      showCodeThenLogin(code, email, password,
        'Mot de passe changé. Votre ancien code ne fonctionne plus : notez ce nouveau code de récupération, il ne sera plus affiché.');
    });
  });

  $('show-register').addEventListener('click', (e) => { e.preventDefault(); show('register'); });
  $('show-login').addEventListener('click', (e) => { e.preventDefault(); show('login'); });
  $('show-forgot').addEventListener('click', (e) => { e.preventDefault(); show('forgot'); });
  $('forgot-back').addEventListener('click', (e) => { e.preventDefault(); show('login'); });
  return (showRegister: boolean) => show(showRegister ? 'register' : 'login');
}
