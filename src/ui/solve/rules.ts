import * as actions from '../../state/actions.ts';
import { capacity } from '../../state/derived.ts';
import { LIMITS, samePair, type AppState } from '../../state/model.ts';
import type { Constraint, LayoutTable } from '../../types.ts';

export const nameIn = (s: AppState, id: string): string => s.guests.find((g) => g.id === id)?.name.trim() || 'Sans nom';

/** Une règle stricte, dite comme la personne l'a saisie. */
export function describeRule(s: AppState, c: Constraint): string {
  switch (c.kind) {
    case 'together': return `${nameIn(s, c.a)} et ${nameIn(s, c.b)} toujours côte à côte`;
    case 'apart': return `${nameIn(s, c.a)} et ${nameIn(s, c.b)} jamais côte à côte`;
    case 'seat': return `${nameIn(s, c.guest)} à la place ${c.seat + 1}`;
    case 'notAtEnd': return `${nameIn(s, c.guest)} jamais en bout de table`;
    case 'zone': return `${nameIn(s, c.guest)} ${c.label}`;
  }
}

/** Retire la règle, et rien d'autre de la fiche ou de la relation. */
export function removeRule(c: Constraint): actions.Action {
  switch (c.kind) {
    case 'together': case 'apart': return (s) =>
      actions.patchPair(s.pairs.find((p) => samePair(p, c)) ?? { a: c.a, b: c.b }, { rule: undefined })(s);
    case 'seat': return actions.setLock(c.seat, undefined);
    case 'notAtEnd': return actions.patchGuest(c.guest, { notAtEnd: undefined });
    case 'zone': return actions.patchGuest(c.guest, { table: undefined });
  }
}

const grow = (t: LayoutTable): LayoutTable | undefined => {
  if (t.shape === 'round') return t.seats < LIMITS.round ? { ...t, seats: t.seats + 1 } : undefined;
  if (t.across >= t.down) return t.across < LIMITS.side ? { ...t, across: t.across + 1 } : undefined;
  return t.down < LIMITS.side ? { ...t, down: t.down + 1 } : undefined;
};

/** Agrandit la première table qui peut, à elle seule, offrir les places manquantes. */
export const enlarge = (): actions.Action => (s) => {
  for (const table of s.layout?.tables ?? []) {
    for (let next = grow(table); next; next = grow(next)) {
      const step = actions.resizeTable(next)(s);
      if (step.refused) break;
      if (capacity(step.state).missing === 0) return step;
    }
  }
  return { ...actions.raw((x) => x)(s), refused: 'Aucune table ne peut être assez agrandie. Ajoutez une table.' };
};
