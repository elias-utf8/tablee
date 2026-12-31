import { createCell, type Readable } from './cell.ts';
import { AUTO_TABLE, seatIds, type AppState } from './model.ts';

/**
 * Ce que montre l'inspecteur. La table unique s'appelle `AUTO_TABLE`. `slot` est un identifiant de `seatIds`, pas un numéro.
 * Choisir une place occupée, c'est choisir l'invité : `seat` désigne une place libre ou sans plan.
 */
export type Selection =
  | { kind: 'none' }
  | { kind: 'seat'; slot: string }
  | { kind: 'table'; id: string }
  | { kind: 'guest'; id: string }
  | { kind: 'pair'; a: string; b: string }
  | { kind: 'detail' }
  | { kind: 'criteria' };

export interface SelectionStore extends Readable<Selection> {
  select(selection: Selection): void;
  clear(): void;
}

const NONE: Selection = { kind: 'none' };

function exists(s: AppState, x: Selection): boolean {
  switch (x.kind) {
    case 'none': case 'detail': case 'criteria': return true;
    case 'seat': return seatIds(s).includes(x.slot);
    case 'table': return s.layout ? s.layout.tables.some((t) => t.id === x.id) : x.id === AUTO_TABLE;
    case 'guest': return s.guests.some((g) => g.id === x.id);
    case 'pair': return x.a !== x.b && [x.a, x.b].every((id) => s.guests.some((g) => g.id === id));
  }
}

/** La table unique et la première table d'un assemblage sont la même : la sélection passe de l'une à l'autre. */
function follow(before: AppState, now: AppState, x: Selection): Selection {
  if (x.kind !== 'table' || !before.layout === !now.layout) return x;
  if (x.id === AUTO_TABLE) return { kind: 'table', id: now.layout!.tables[0]!.id };
  return x.id === before.layout?.tables[0]!.id ? { kind: 'table', id: AUTO_TABLE } : x;
}

/** La sélection s'efface seule quand ce qu'elle désigne disparaît. */
export function createSelection(store: Readable<AppState>): SelectionStore {
  const cell = createCell<Selection>(NONE);
  let before = store.get();
  store.subscribe(() => {
    const now = store.get();
    const next = follow(before, now, cell.get());
    before = now;
    cell.set(exists(now, next) ? next : NONE);
  });
  return {
    get: cell.get,
    subscribe: cell.subscribe,
    select: (selection) => cell.set(exists(store.get(), selection) ? selection : NONE),
    clear: () => cell.set(NONE),
  };
}

/** Numéro du siège choisi, pour lire `plan.seats[i]`. */
export function selectedSeat(state: AppState, selection: Selection): number | undefined {
  if (selection.kind !== 'seat') return undefined;
  const seat = seatIds(state).indexOf(selection.slot);
  return seat < 0 ? undefined : seat;
}
