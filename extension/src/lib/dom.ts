// Petits outils d'affichage communs aux pages.
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Crée un élément. Les chaînes passées en enfants deviennent du texte, jamais du HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.append(...children);
  return element;
}

export function link(href: string, className: string, ...children: (Node | string)[]): HTMLAnchorElement {
  const a = el('a', className, ...children);
  a.href = href;
  return a;
}

/** Message de la page (#status), annoncé aussi par les lecteurs d'écran. */
export function say(message = '', kind: 'ok' | 'error' = 'error', ...extra: Node[]): void {
  const status = $('status');
  status.replaceChildren(message, ...extra);
  status.className = kind;
}
