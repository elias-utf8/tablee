import * as actions from '../../state/actions.ts';
import { app } from '../../state/instance.ts';

/** Applique une action, dit ce qu'elle a refusé ou effacé, sinon propose de l'annuler. */
export function act(label: string, action: actions.Action, done?: string): actions.Step {
  const before = app.store.get();
  const step = app.store.dispatch(label, action);
  // Sans changement, « Annuler » toucherait l'étape précédente.
  if (!app.report(step) && done && app.store.get() !== before) app.offerUndo(done);
  return step;
}

export const clearLocks = () => { act('Libérer toutes les places', actions.clearLocks(), 'Toutes les places réservées sont libérées.'); };
