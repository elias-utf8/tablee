import * as actions from '../../state/actions.ts';
import { app } from '../../state/instance.ts';
import { displayName } from './words.ts';

/**
 * Applique une action et dit ce qu'elle a refusé ou effacé.
 * `undo` : phrase à afficher avec « Annuler ». `merge` : pour les champs de texte seulement.
 */
export function act(label: string, action: actions.Action, { undo, merge }: { undo?: string; merge?: string } = {}): actions.Step {
  const before = app.store.get();
  const step = app.store.dispatch(label, action, merge);
  if (step.refused) {
    app.notices.notify(step.refused, { tone: 'bad' });
    if (step.state === before) return step;
  }
  const text = [undo, actions.describeLost(step)].filter(Boolean).join(' ');
  if (text && step.state !== before) app.offerUndo(text);
  return step;
}

/** Donne le focus au premier élément visible trouvé, une fois l'écran redessiné. */
export function focusSoon(...selectors: string[]): void {
  let tries = 4;
  const attempt = () => {
    for (const selector of selectors) {
      const el = [...document.querySelectorAll<HTMLElement | SVGElement>(selector)].find((x) => x.getClientRects().length > 0);
      if (el) { el.focus(); return; }
    }
    if (--tries > 0) requestAnimationFrame(attempt);
  };
  // Deux images : un panneau qui se ferme rend d'abord le focus de son côté.
  requestAnimationFrame(() => requestAnimationFrame(attempt));
}
/** Le seul arrêt de tabulation du dessin, utile quand la liste n'est pas à l'écran. */
export const PLAN = '.plan-view [tabindex="0"]';

/** Retire un invité, propose d'annuler et passe à la personne suivante de la liste. */
export function removeGuest(id: string): void {
  const { guests } = app.store.get();
  const at = guests.findIndex((g) => g.id === id);
  if (at < 0) return;
  const next = guests[at + 1] ?? guests[at - 1];
  const name = displayName(guests[at]);
  act(`Retirer ${name}`, actions.removeGuest(id), { undo: `${name} ne fait plus partie des invités.` });
  focusSoon(...(next ? [`[data-guest="${CSS.escape(next.id)}"] .row`, PLAN] : []), '.guests-add .input');
}
