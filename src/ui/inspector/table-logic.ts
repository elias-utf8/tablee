import { replaceTable } from '../../layout.ts';
import { raw, type Action } from '../../state/actions.ts';
import { AUTO_TABLE, lastIds, seatIds, tableSpec, type AppState, type Lost, type TableKind } from '../../state/model.ts';
import type { LayoutTable } from '../../types.ts';

export type Side = 'top' | 'right' | 'bottom' | 'left';
export type Counts = Record<Side, number>;
export type RectTable = Extract<LayoutTable, { shape: 'rect' }>;
type Layout = NonNullable<AppState['layout']>;
interface Change<T extends LayoutTable = LayoutTable> {
  table: T;
  closed: string[];
  /** Nouvel identifiant des places qui se décalent. Les autres gardent le leur. */
  moved?: ReadonlyMap<string, string>;
}

const LETTER: Record<Side, string> = { top: 'T', right: 'R', bottom: 'B', left: 'L' };
export const OPPOSITE: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };

export const kindOf = (t: LayoutTable): TableKind => (t.shape === 'round' ? 'round' : t.across === t.down ? 'square' : 'rect');
const slotCount = (t: LayoutTable) => (t.shape === 'round' ? t.seats : 2 * (t.across + t.down));
/** Places retirées à la main de cette table. */
export const removedFrom = (t: LayoutTable, closed: readonly string[]) => closed.filter((s) => s.startsWith(`${t.id}:`));

/** Places de chaque côté, y compris celles qu'une table collée masque. */
export function sideCounts(t: RectTable, closed: readonly string[]): Counts {
  const open = (side: Side, length: number) =>
    Array.from({ length }, (_, i) => `${t.id}:${LETTER[side]}${i}`).filter((id) => !closed.includes(id)).length;
  return { top: open('top', t.across), bottom: open('bottom', t.across), left: open('left', t.down), right: open('right', t.down) };
}

export const isEven = (counts: Counts, side: Side) => counts[side] === counts[OPPOSITE[side]];

/**
 * Donne `count` places à un côté sans toucher à celui d'en face. Une table a autant
 * d'emplacements de part et d'autre : ceux qu'on n'a pas demandés sont retirés.
 */
export function withSide(t: RectTable, closed: readonly string[], side: Side, count: number): Change<RectTable> {
  const facing = OPPOSITE[side];
  const wide = side === 'top' || side === 'bottom';
  const id = (s: Side, i: number) => `${t.id}:${LETTER[s]}${i}`;
  /** Emplacements en vis-à-vis. `from` : rang avant la modification. */
  let spots = Array.from({ length: wide ? t.across : t.down }, (_, i) => ({ own: !closed.includes(id(side, i)), other: !closed.includes(id(facing, i)), from: i }));
  const total = () => spots.filter((x) => x.own).length;
  while (total() > count) {
    // Vider d'abord un emplacement déjà vide en face : la table rétrécit au lieu d'avoir un trou.
    const spot = spots.findLast((x) => x.own && !x.other) ?? spots.findLast((x) => x.own)!;
    spot.own = false;
    if (!spot.other) spots = spots.filter((x) => x !== spot);
  }
  while (total() < count) {
    const gone = spots.find((x) => !x.own);
    if (gone) gone.own = true;
    else spots.push({ own: true, other: false, from: -1 });
  }
  while (spots.length > 0 && !spots.at(-1)!.own && !spots.at(-1)!.other) spots.pop();
  const prefixes = [side, facing].map((s) => `${t.id}:${LETTER[s]}`);
  return {
    table: { ...t, ...(wide ? { across: spots.length } : { down: spots.length }) },
    closed: [
      ...closed.filter((x) => !prefixes.some((p) => x.startsWith(p))),
      ...spots.flatMap((x, i) => [...(x.own ? [] : [id(side, i)]), ...(x.other ? [] : [id(facing, i)])]),
    ],
    moved: new Map(spots.flatMap((x, i) => (x.from < 0 || x.from === i ? [] : [side, facing].map((s) => [id(s, x.from), id(s, i)] as const)))),
  };
}
export function withBothSides(t: RectTable, closed: readonly string[], side: Side, count: number): Change<RectTable> {
  const first = withSide(t, closed, side, count);
  const { moved, ...second } = withSide(first.table, first.closed, OPPOSITE[side], count);
  const then = (slot: string) => moved!.get(slot) ?? slot;
  return { ...second, moved: new Map([...moved!, ...[...first.moved!].map(([from, to]) => [from, then(to)] as const)]) };
}

/** Même table sous une autre forme, avec au moins autant de places. */
export function reshape(t: LayoutTable, closed: readonly string[], kind: TableKind): Change {
  const { id, name, x, y } = t;
  const base = { id, name, x, y };
  const count = Math.max(1, slotCount(t) - removedFrom(t, closed).length);
  const rest = closed.filter((s) => !s.startsWith(`${id}:`));
  if (kind === 'round') return { table: { ...base, shape: 'round', seats: Math.max(2, count) }, closed: rest };
  if (kind === 'square') {
    const side = Math.ceil(count / 4);
    return { table: { ...base, shape: 'rect', across: side, down: side }, closed: rest };
  }
  return { table: { ...base, shape: 'rect', across: Math.max(2, Math.ceil((count - 2) / 2)), down: 1 }, closed: rest };
}

/** L'assemblage affiché. La table automatique y est décrite avec les places qu'elle a en ce moment. */
export function layoutOf(s: AppState): Layout {
  if (s.layout) return s.layout;
  const spec = tableSpec(s);
  const id = `t${lastIds(s).table + 1}`;
  const base = { id, name: 'Table 1', x: 0, y: 0 };
  if (spec.shape !== 'rect') return { tables: [{ ...base, shape: 'round', seats: Math.max(1, s.guests.length) }], closed: [] };
  return {
    tables: [{ ...base, shape: 'rect', across: spec.top, down: spec.right }],
    closed: [...(spec.bottom < spec.top ? [`${id}:B0`] : []), ...(spec.left < spec.right ? [`${id}:L0`] : [])],
  };
}
export const tableIn = (s: AppState, id: string): LayoutTable | undefined =>
  (id === AUTO_TABLE ? (s.layout ? undefined : layoutOf(s).tables[0]) : s.layout?.tables.find((t) => t.id === id));

/** Modifie une table. Appliqué à la table automatique, fixe d'abord son nombre de places. */
export const changeTable = (id: string, change: (t: LayoutTable, closed: string[]) => Change): Action => (s) => {
  const t = tableIn(s, id);
  if (!t) return raw((x) => x)(s);
  const { tables, closed } = layoutOf(s);
  const next = change(t, closed);
  const step = raw((x) => ({ ...x, layout: { tables: replaceTable(tables, next.table), closed: next.closed } }))(s);
  return step.refused || !next.moved?.size ? step : { ...step, ...follow(s, step.state, next.moved) };
};

/** Les places réservées et les repères suivent leur chaise quand elle change d'identifiant. */
function follow(s: AppState, next: AppState, moved: ReadonlyMap<string, string>): { state: AppState; lost: Lost } {
  const before = seatIds({ ...s, layout: layoutOf(s) });
  const after = new Map(seatIds(next).map((slot, i) => [slot, i]));
  // Une place supprimée ne doit pas céder sa réservation à celle qui prend son identifiant.
  const taken = new Set(moved.values());
  const place = (seat: number) => {
    const slot = before[seat]!;
    return after.get(moved.get(slot) ?? (taken.has(slot) ? '' : slot));
  };
  const lost: Lost = { locks: [], accessibleSeats: [], kitchenSeats: [] };
  const marks = (key: 'accessibleSeats' | 'kitchenSeats') => s[key].flatMap((seat) => {
    const to = place(seat);
    if (to === undefined) lost[key].push(seat);
    return to ?? [];
  });
  const locks = s.locks.flatMap((l) => {
    const seat = place(l.seat);
    if (seat === undefined) lost.locks.push(l);
    return seat === undefined ? [] : [{ ...l, seat }];
  });
  return { state: { ...next, locks, accessibleSeats: marks('accessibleSeats'), kitchenSeats: marks('kitchenSeats') }, lost };
}

/** Fixe le nombre de places de la table automatique, sans rien changer d'autre. */
export const fixTable = (): Action => changeTable(AUTO_TABLE, (table, closed) => ({ table, closed }));

/** Tourne une table d'un quart de tour dans le sens horaire, ou d'une demi-place si elle est ronde. */
export const turnTable = (id: string): Action => changeTable(id, (t, closed) => {
  if (t.shape === 'round') return { table: { ...t, turned: !t.turned }, closed };
  const at = (letter: string, i: number) => `${t.id}:${letter}${i}`;
  const moved = new Map([
    ...Array.from({ length: t.across }, (_, i) => [[at('T', i), at('R', i)], [at('B', i), at('L', i)]] as const).flat(),
    ...Array.from({ length: t.down }, (_, i) => [[at('R', i), at('B', t.down - 1 - i)], [at('L', i), at('T', t.down - 1 - i)]] as const).flat(),
  ]);
  return { table: { ...t, across: t.down, down: t.across }, closed: closed.map((slot) => moved.get(slot) ?? slot), moved };
});

/** Revient à une table ajustée au nombre d'invités, en gardant la forme de la première. */
export const followGuests = (): Action => raw((s) => {
  const { layout, ...rest } = s;
  const t = layout?.tables[0];
  if (!t) return s;
  const guests = s.guests.map(({ table: _, ...g }) => g);
  if (t.shape === 'round') return { ...rest, guests, shape: 'round' };
  const { left, right } = sideCounts(t, layout!.closed);
  return { ...rest, guests, shape: 'rect', ends: ((left > 0 ? 1 : 0) + (right > 0 ? 1 : 0)) as 0 | 1 | 2 };
});
