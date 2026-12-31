import { keepIds, type Action, type Step } from './actions.ts';
import { createCell, type Readable } from './cell.ts';
import { createHistory, push, redo, undo, type History } from './history.ts';
import { stable, type AppState } from './model.ts';

/**
 * Nature de la dernière modification. `typing` : elle portait une `mergeKey`.
 * `merged` : elle a remplacé l'étape précédente, à laquelle on ne peut plus revenir.
 */
export interface LastChange { kind: 'none' | 'discrete' | 'typing' | 'replace' | 'history' | 'seed'; merged: boolean }

export interface Store extends Readable<AppState> {
  /**
   * Applique une action et l'ajoute à l'historique. Rien n'est ajouté si l'état ne
   * change pas. Les modifications rapprochées de même `mergeKey` font une seule étape.
   */
  dispatch(label: string, action: Action, mergeKey?: string): Step;
  /** Remplace tout (import, autre onglet). Peut être annulé. */
  replace(label: string, state: AppState, mergeKey?: string): void;
  /** Renvoie le nom de l'étape annulée ou rétablie, ou `undefined` s'il n'y en a pas. */
  undo(): string | undefined;
  redo(): string | undefined;
  /** Change la graine sans créer d'étape. */
  setSeed(seed: number): void;
  lastChange(): LastChange;
  /** Noms des étapes que « Annuler » et « Rétablir » toucheraient. */
  history: Readable<{ undo?: string; redo?: string }>;
}

export function createStore(initial: AppState): Store {
  let h: History<AppState> = createHistory(initial);
  const state = createCell(initial);
  const history = createCell<{ undo?: string; redo?: string }>({});

  let change: LastChange = { kind: 'none', merged: false };

  const apply = (next: History<AppState>, kind: LastChange['kind']) => {
    change = { kind, merged: kind === 'typing' && next.past === h.past };
    h = next;
    const labels = { undo: h.past.at(-1)?.label, redo: h.future[0]?.label };
    const shown = history.get();
    if (labels.undo !== shown.undo || labels.redo !== shown.redo) history.set(labels);
    state.set(h.present);
  };
  /** La graine et la numérotation ne reviennent jamais en arrière. */
  const travel = (next: History<AppState>): string | undefined => {
    if (next === h) return undefined;
    const label = next.past.length < h.past.length ? h.past.at(-1)!.label : h.future[0]!.label;
    const { seed } = h.present;
    const present = keepIds(h.present, next.present.seed === seed ? next.present : { ...next.present, seed });
    apply({ ...next, present }, 'history');
    return label;
  };

  return {
    get: state.get,
    subscribe: state.subscribe,
    history,
    lastChange: () => change,
    dispatch(label, action, mergeKey) {
      const step = action(h.present);
      if (step.state === h.present || stable(step.state) === stable(h.present)) return { ...step, state: h.present };
      apply(push(h, step.state, label, mergeKey), mergeKey === undefined ? 'discrete' : 'typing');
      return step;
    },
    replace(label, next, mergeKey) { apply(push(h, keepIds(h.present, next), label, mergeKey), 'replace'); },
    undo: () => travel(undo(h)),
    redo: () => travel(redo(h)),
    setSeed(seed) { if (seed !== h.present.seed) apply({ ...h, present: { ...h.present, seed } }, 'seed'); },
  };
}
