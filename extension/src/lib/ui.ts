// Composants communs à toutes les pages (docs/design/components.md). Textes insérés comme texte, jamais comme HTML.
import { GENERATION_ICONS, KIND_ICONS, thumbnail } from './article-row';
import { kindLabel, safeHref } from './board';
import { safeImageUrl, youtubeThumbnail } from './card-images';
import { el, link } from './dom';
import type { GenerationKind } from './generate';
import { generationKindLabel } from './generations';
import { icon, type IconName } from './icons';
import type { Kind } from './page-support';

export interface ActionOptions {
  /** Info-bulle et, avec `subject`, nom lu par les lecteurs d'écran. */
  label: string;
  subject: string;
  onClick: () => void;
  disabled?: boolean;
  /** Pourquoi le bouton est désactivé (ex. catégorie non choisie) : remplace l'info-bulle. */
  blocked?: string;
}

function action(className: string, { label, subject, onClick, disabled, blocked }: ActionOptions, ...content: (Node | string)[]): HTMLButtonElement {
  const button = el('button', className, ...content);
  button.type = 'button';
  button.title = blocked ?? label;
  button.setAttribute('aria-label', `${label} : « ${subject} »`);
  button.disabled = Boolean(disabled || blocked);
  button.addEventListener('click', onClick);
  return button;
}

/** « Cours » ou « Résumé » : même pastille, même icône partout. */
export function generateButton(kind: GenerationKind, options: Omit<ActionOptions, 'label'>): HTMLButtonElement {
  const label = generationKindLabel(kind);
  const button = action(`soft ${kind}`, { ...options, label }, icon(GENERATION_ICONS[kind]), label);
  button.dataset.kind = kind;
  button.dataset.action = kind;
  return button;
}

/** Bouton réduit à son icône (garder, supprimer). `name` l'identifie dans la page. */
export function iconAction(name: string, image: IconName, options: ActionOptions, danger = false): HTMLButtonElement {
  const button = action(danger ? 'icon-button danger' : 'icon-button', options, icon(image));
  button.dataset.action = name;
  return button;
}

/** Aperçu de la page ouverte : son image, sinon l'icône de son type (popup CA-13). */
export function pageThumbnail(kind: Kind, url: string, image: string | undefined): HTMLElement {
  return thumbnail({ id: 0, kind, image: youtubeThumbnail(url) ?? safeImageUrl(image ?? '') });
}

export interface MediaCard {
  id: number;
  kind: Kind;
  url: string;
  title: string;
  image: string | null;
  /** Au-dessus du titre : centre d'intérêt ou source suivie. */
  eyebrow: string;
  /** Sous le titre : site, date. */
  meta: string;
  reason?: string;
  /** Texte d'attente : les boutons sont alors remplacés par un indicateur. */
  waiting?: string;
  actions: () => HTMLElement[];
}

/** Carte d'une page à lire (recommandations, Mes Favoris). Titre et adresse viennent du web : lien http(s) vérifié. */
export function mediaCard({ id, kind, url, title, image, eyebrow, meta, reason, waiting, actions }: MediaCard): HTMLLIElement {
  const href = safeHref(url);
  const heading = href ? link(href, 'reco-title', title) : el('span', 'reco-title', title);
  if (heading instanceof HTMLAnchorElement) {
    heading.target = '_blank';
    heading.rel = 'noopener noreferrer';
  }
  const card = el('li', 'reco',
    el('div', 'reco-cover', thumbnail({ id, kind, image }), el('span', 'tag kind', icon(KIND_ICONS[kind] ?? 'doc'), kindLabel(kind))),
    el('div', 'reco-body', el('p', 'reco-subject', eyebrow), heading, el('p', 'muted reco-site', meta), ...(reason ? [el('p', 'reco-reason', reason)] : [])),
    waiting ? el('p', 'generating', el('span', 'spinner'), waiting) : el('div', 'reco-actions', ...actions()));
  card.dataset.id = String(id);
  return card;
}
