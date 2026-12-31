import type { Step } from './actions.ts';
import { describeLost } from './actions.ts';
import { count } from '../text.ts';
import { createNotices, type Notices } from './notices.ts';
import { createPersistence, type Persistence } from './persistence.ts';
import { createSelection, type SelectionStore } from './selection.ts';
import { createSolving, type Solving } from './solving.ts';
import { createStore, type Store } from './store.ts';
import { solveInWorker, type Solver } from './worker-client.ts';

export interface App {
  store: Store;
  solving: Solving;
  selection: SelectionStore;
  notices: Notices;
  persistence: Persistence;
  /**
   * Affiche un message avec « Annuler ». Il disparaît dès la modification suivante. Si le
   * calcul qui suit change des voisins, il est complété : « 4 invités ont changé de voisins. »
   */
  offerUndo(text: string): void;
  /** Affiche ce qu'une action a refusé ou effacé, s'il y a lieu. Renvoie vrai si un message est affiché. */
  report(step: Step): boolean;
}

export interface AppOptions {
  storage?: Storage | undefined;
  events?: EventTarget;
  solver?: Solver;
  /** Calcul automatique, activé par défaut. */
  auto?: boolean;
  delay?: number;
}

/** Assemble les modules. Les tests passent leur propre stockage et leur propre calcul. */
export function createApp({ storage, events, solver = solveInWorker, auto = true, delay }: AppOptions = {}): App {
  const persistence = createPersistence(storage, events);
  const store = createStore(persistence.loaded.state);
  // Avant les autres : `savePlan` dépend de l'état de l'enregistrement.
  persistence.attach(store);
  const solving = createSolving(store, {
    solver, auto, ...(delay !== undefined && { delay }), saved: persistence.loadPlan(), save: persistence.savePlan,
  });
  const selection = createSelection(store);
  const notices = createNotices();

  let offered: { id: number; text: string } | undefined;

  const offerUndo = (text: string) => {
    const seen = store.get();
    let stop = () => {};
    const id = notices.notify(text, { action: { label: 'Annuler', run: () => { notices.dismiss(id); store.undo(); } } });
    offered = { id, text };
    stop = store.subscribe(() => {
      // Une nouvelle graine n'est pas une modification.
      const { seed } = store.get();
      if (seen.seed !== seed && isOnlySeed(seen, store.get())) return;
      stop();
      notices.dismiss(id);
    });
  };
  let announced = solving.get().change?.id;
  solving.subscribe(() => {
    const { change } = solving.get();
    if (!change || change.id === announced) return;
    announced = change.id;
    if (change.reason !== 'auto' || change.quiet || change.moved.length === 0) return;
    // Sans rien qui distingue les plans, un changement de voisins n'apprend rien.
    if (solving.get().plan?.neighbors.every((n) => n.reasons.length === 0)) return;
    const text = `${count(change.moved.length, 'invité a', 'invités ont')} changé de voisins.`;
    // Un seul « Annuler » à la fois : compléter celui de la modification en cause.
    const previous = offered && notices.get().some((n) => n.id === offered!.id) ? offered : undefined;
    if (previous) notices.dismiss(previous.id);
    offerUndo(previous ? `${previous.text} ${text}` : text);
  });

  const report = (step: Step): boolean => {
    if (step.refused) notices.notify(step.refused, { tone: 'bad' });
    const lost = describeLost(step);
    if (lost) offerUndo(lost);
    return step.refused !== undefined || lost !== undefined;
  };
  return { store, solving, selection, notices, persistence, offerUndo, report };
}

const isOnlySeed = (a: object, b: object): boolean => {
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  return Object.keys({ ...x, ...y }).every((k) => k === 'seed' || Object.is(x[k], y[k]));
};
