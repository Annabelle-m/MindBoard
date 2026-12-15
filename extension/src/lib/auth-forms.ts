// Formulaires de connexion et d'inscription, communs au popup et à login.html (mêmes identifiants dans les deux pages).
import { authErrorMessage, login, register, type User } from './auth';
import { $ } from './dom';

const text = (data: FormData, name: string) => String(data.get(name) ?? '');

/** Branche les formulaires. Renvoie la fonction qui choisit lequel est affiché. */
export function mountAuthForms(say: (message?: string) => void, onUser: (user: User) => void = () => {}): (showRegister: boolean) => void {
  const loginForm = $<HTMLFormElement>('login-form');
  const registerForm = $<HTMLFormElement>('register-form');

  /** Désactive le formulaire pendant l'appel : un double clic n'envoie rien de plus. */
  async function submit(form: HTMLFormElement, action: (data: FormData) => Promise<User>): Promise<void> {
    const buttons = form.querySelectorAll('button');
    buttons.forEach((b) => (b.disabled = true));
    say();
    try {
      onUser(await action(new FormData(form)));
      form.reset();
    } catch (e) {
      say(authErrorMessage(e));
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  }

  loginForm.addEventListener('submit', (event) => {
    event.preventDefault();
    void submit(loginForm, (d) => login(text(d, 'email'), text(d, 'password')));
  });
  registerForm.addEventListener('submit', (event) => {
    event.preventDefault();
    void submit(registerForm, (d) =>
      register({
        first_name: text(d, 'first_name'),
        last_name: text(d, 'last_name'),
        email: text(d, 'email'),
        password: text(d, 'password'),
      }),
    );
  });

  const show = (showRegister: boolean) => {
    registerForm.hidden = !showRegister;
    loginForm.hidden = showRegister;
    say();
  };
  $('show-register').addEventListener('click', (e) => { e.preventDefault(); show(true); });
  $('show-login').addEventListener('click', (e) => { e.preventDefault(); show(false); });
  return show;
}
