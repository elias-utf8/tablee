import { DEFAULT_SETTINGS } from '../affinity.ts';
import { halfSize, openSlots, replaceTable, snapTable, type Point, type Slot } from '../layout.ts';
import type { Criterion, Guest, LayoutTable, Relation, TableSpec } from '../types.ts';

/**
 * Limites appliquées aux modifications. Un fichier plus ancien qui les dépasse
 * reste lisible en entier : seuls les nouveaux ajouts sont refusés.
 */
export const LIMITS = {
  guests: 200,
  tables: 20,
  /** Places d'un côté d'une table rectangulaire. */
  side: 30,
  /** Places d'une table ronde. */
  round: 60,
  /** Places de toutes les tables réunies. */
  seats: 400,
} as const;

/** Identifiant de la table unique, quand `layout` est absent. Aucune table d'un assemblage ne le porte. */
export const AUTO_TABLE = 'auto';

/** Relation et règle de placement d'une paire, réunies pour la saisie. */
export interface Pair extends Relation {
  rule?: 'together' | 'apart';
}

/** Fiche d'un invité, avec ses règles de placement. */
export interface GuestEntry extends Guest {
  /** Jamais en bout de table : règle stricte. */
  notAtEnd?: boolean;
  /** Identifiant de la table imposée, s'il y a plusieurs tables. */
  table?: string;
}

export interface AppState {
  version: 1;
  guests: GuestEntry[];
  pairs: Pair[];
  locks: { guest: string; seat: number }[];
  shape: 'round' | 'rect';
  /** Nombre de bouts de table occupés (rectangle seulement). */
  ends: 0 | 1 | 2;
  /** Assemblage de tables. Absent : une seule table, ajustée au nombre d'invités. */
  layout?: { tables: LayoutTable[]; /** Places retirées à la main. */ closed: string[] };
  accessibleSeats: number[];
  kitchenSeats: number[];
  /** Compter les liens de parenté déduits des liens saisis. */
  useDerived: boolean;
  alternateSex: boolean;
  weights: Record<Criterion, number>;
  lambda: number;
  /** Graine du calcul. Hors de l'historique : annuler ne la change pas. */
  seed: number;
  /** Plus grands numéros déjà donnés, pour ne jamais réutiliser un identifiant. */
  last?: { guest: number; table: number };
}

export const emptyState = (): AppState => ({
  version: 1,
  guests: [], pairs: [], locks: [],
  shape: 'rect', ends: 2,
  accessibleSeats: [], kitchenSeats: [],
  useDerived: true,
  alternateSex: DEFAULT_SETTINGS.alternateSex,
  weights: { ...DEFAULT_SETTINGS.weights },
  lambda: DEFAULT_SETTINGS.lambda,
  seed: DEFAULT_SETTINGS.seed,
});

// ------------------------------------------------------------------------ Sièges

/** Vrai pour les deux ordres d'une même paire. */
export const samePair = (x: { a: string; b: string }, y: { a: string; b: string }) =>
  (x.a === y.a && x.b === y.b) || (x.a === y.b && x.b === y.a);
export const pairKey = ({ a, b }: { a: string; b: string }) => JSON.stringify(a < b ? [a, b] : [b, a]);

/** JSON dont les clés sont triées, pour comparer deux valeurs. `skip` : clé ignorée. */
export const stable = (value: unknown, skip?: string): string => JSON.stringify(value, (key, x: unknown) => {
  if (skip !== undefined && key === skip) return undefined;
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return x;
  return Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)));
});

/** Places utilisables d'un assemblage, gardées en mémoire. */
const slotCache = new WeakMap<object, Slot[]>();
export function layoutSlots(layout: NonNullable<AppState['layout']>): Slot[] {
  let slots = slotCache.get(layout);
  if (!slots) slotCache.set(layout, slots = openSlots(layout.tables, layout.closed));
  return slots;
}

export function tableSpec(state: AppState): TableSpec {
  const { accessibleSeats, kitchenSeats, layout } = state;
  if (layout) return { shape: 'layout', ...layout, accessibleSeats, kitchenSeats };
  const n = state.guests.length;
  if (state.shape === 'round') return { shape: 'round', seats: n, accessibleSeats, kitchenSeats };
  const ends = Math.min(state.ends, n);
  return {
    shape: 'rect',
    top: Math.ceil((n - ends) / 2),
    bottom: Math.floor((n - ends) / 2),
    left: ends === 2 ? 1 : 0,
    right: ends >= 1 ? 1 : 0,
    accessibleSeats, kitchenSeats,
  };
}

/** Deux états de même clé ont les mêmes personnes et les mêmes sièges. */
export const seatingKey = (s: AppState): string =>
  // Renommer une table ne change pas les places.
  stable([s.layout ?? [s.shape, s.shape === 'rect' ? s.ends : 0], s.guests.map((g) => g.id)], 'name');

/**
 * Identifiant de chaque siège, dans l'ordre du solveur : son côté et son rang sur ce
 * côté. Il ne change pas quand la table grandit ou rétrécit. L'enregistrement, lui,
 * garde des numéros de siège, comme depuis la première version.
 */
export function seatIds(s: AppState): string[] {
  if (s.layout) return layoutSlots(s.layout).map((x) => x.id);
  const spec = tableSpec(s);
  if (spec.shape !== 'rect') return s.guests.map((_, i) => `round:O${i}`);
  const side = (name: string, count: number) => Array.from({ length: count }, (_, i) => `rect:${name}${i}`);
  return [...side('T', spec.top), ...side('R', spec.right), ...side('B', spec.bottom).reverse(), ...side('L', spec.left)];
}

/**
 * Numéro, dans `next`, de chaque siège de `previous`, ou `undefined` s'il a disparu.
 * Une table unique correspond à la première table d'un assemblage.
 */
export function matchSeats(previous: AppState, next: AppState): (number | undefined)[] {
  // Même identifiant des deux côtés : comparer comme deux assemblages.
  const ids = (s: AppState, other: AppState) => (!s.layout && other.layout
    ? layoutSlots(toLayout(s, other.layout.tables[0]!.id)).map((x) => x.id) : seatIds(s));
  const after = new Map(ids(next, previous).map((id, i) => [id, i]));
  return ids(previous, next).map((id) => after.get(id));
}

/** Verrous et repères effacés parce que leur siège a disparu. */
export interface Lost {
  locks: { guest: string; seat: number }[];
  accessibleSeats: number[];
  kitchenSeats: number[];
}

/**
 * À appliquer après toute modification : verrous et repères suivent leur siège.
 * Ceux dont le siège n'existe plus sont effacés, et rendus dans `lost`.
 */
export function reconcile(previous: AppState, next: AppState): { state: AppState; cleared: boolean; lost: Lost } {
  const places = matchSeats(previous, next);
  const lost: Lost = { locks: [], accessibleSeats: [], kitchenSeats: [] };
  if (places.every((seat, i) => seat === i)) return { state: next, cleared: false, lost };
  const follow = (seat: number) => places[seat];
  const seats = (list: number[], gone: number[]) => list.flatMap((s) => {
    const seat = follow(s);
    if (seat === undefined) gone.push(s);
    return seat ?? [];
  });
  const locks = next.locks.flatMap((l) => {
    const seat = follow(l.seat);
    if (seat === undefined) lost.locks.push(l);
    return seat === undefined ? [] : [{ ...l, seat }];
  });
  const state = {
    ...next, locks,
    accessibleSeats: seats(next.accessibleSeats, lost.accessibleSeats), kitchenSeats: seats(next.kitchenSeats, lost.kitchenSeats),
  };
  return { state, cleared: lost.locks.length + lost.accessibleSeats.length + lost.kitchenSeats.length > 0, lost };
}

const numberIn = (id: string, prefix: string) => Number(new RegExp(`^${prefix}(\\d{1,9})$`).exec(id)?.[1] ?? 0);
/** Plus grands numéros d'identifiant présents ou déjà donnés. */
export const lastIds = (s: AppState): NonNullable<AppState['last']> => ({
  guest: Math.max(s.last?.guest ?? 0, ...s.guests.map((g) => numberIn(g.id, 'g'))),
  table: Math.max(s.last?.table ?? 0, ...(s.layout?.tables ?? []).map((t) => numberIn(t.id, 't'))),
});

/** Noms d'une liste collée : un par ligne, ou séparés par des virgules s'il n'y a qu'une ligne. */
export function splitNames(text: string): string[] {
  const list = text.trim();
  return list.split(/[\n\r\u2028]/.test(list) ? /[\n\r\u2028]+/ : /[,;]+/)
    .map((name) => name.replace(/\s+/g, ' ').replace(/^[ ,;]+|[ ,;]+$/g, '')).filter(Boolean);
}

export function addGuests(state: AppState, text: string): AppState {
  let { guest: last } = lastIds(state);
  const added = splitNames(text).map((name): Guest => ({ id: `g${++last}`, name }));
  return { ...state, guests: [...state.guests, ...added] };
}

export function removeGuest(state: AppState, id: string): AppState {
  return {
    ...state,
    guests: state.guests.filter((g) => g.id !== id),
    pairs: state.pairs.filter((p) => p.a !== id && p.b !== id),
    locks: state.locks.filter((l) => l.guest !== id),
  };
}

/** Réserve un siège à une personne, ou le libère si `guest` est absent. */
export function setLock(state: AppState, seat: number, guest: string | undefined): AppState {
  const locks = state.locks.filter((l) => l.seat !== seat && l.guest !== guest);
  return { ...state, locks: guest ? [...locks, { guest, seat }] : locks };
}

// ---------------------------------------------------------------- Tables

export type TableKind = 'rect' | 'square' | 'round';

/** Le même agencement, décrit comme un assemblage d'une table. L'ordre des sièges est conservé. */
function toLayout(state: AppState, id = `t${lastIds(state).table + 1}`): NonNullable<AppState['layout']> {
  if (state.layout) return state.layout;
  const base = { id, name: 'Table 1', x: 0, y: 0 };
  const n = state.guests.length;
  if (state.shape === 'round') return { tables: [{ ...base, shape: 'round', seats: Math.max(1, n) }], closed: [] };
  const ends = Math.min(state.ends, n);
  const top = Math.ceil((n - ends) / 2);
  const closed: string[] = [];
  if ((n - ends) % 2 === 1) closed.push(`${id}:B0`);
  if (ends === 1) closed.push(`${id}:L0`);
  return { tables: [{ ...base, shape: 'rect', across: top, down: ends > 0 ? 1 : 0 }], closed };
}

const withinSides = (t: LayoutTable): LayoutTable => (t.shape === 'round'
  ? { ...t, seats: Math.min(t.seats, LIMITS.round) }
  : { ...t, across: Math.min(t.across, LIMITS.side), down: Math.min(t.down, LIMITS.side) });

/** Ajoute une table au bord droit de l'ensemble, collée si possible, et rend ce que cela efface. */
export function extendLayout(state: AppState, kind: TableKind): { state: AppState; lost: Lost } {
  const layout = toLayout(state);
  // Une table ajustée à un très grand nombre d'invités est ramenée à une taille permise.
  const tables = state.layout ? layout.tables : layout.tables.map(withinSides);
  const number = 1 + Math.max(lastIds(state).table, lastIds({ ...state, layout }).table);
  let label = tables.length + 1;
  while (tables.some((t) => t.name === `Table ${label}`)) label++;
  const base = { id: `t${number}`, name: `Table ${label}`, x: 0, y: 0 };
  const table: LayoutTable = kind === 'round' ? { ...base, shape: 'round', seats: 5 }
    : { ...base, shape: 'rect', across: kind === 'square' ? 1 : 2, down: 1 };
  const last = tables.reduce((a, b) => (b.x + halfSize(b).x > a.x + halfSize(a).x ? b : a));
  const glued = { x: last.x + halfSize(last).x + halfSize(table).x, y: last.y };
  const place = (target: Point, reach?: number) =>
    ({ ...layout, tables: [...tables, { ...table, ...snapTable([...tables, table], table.id, target, reach) }] });
  let next = place(glued);
  // Collée, elle prendrait la dernière place d'une autre table : la poser à l'écart.
  const open = layoutSlots(next);
  if (next.tables.some((t) => !open.some((s) => s.table === t.id))) next = place({ x: glued.x + 150, y: glued.y }, 0);
  const converted: AppState = { ...state, layout };
  return reconcile(converted, { ...converted, layout: next });
}

export const addTable = (state: AppState, kind: TableKind): AppState => extendLayout(state, kind).state;

const withTables = (state: AppState, tables: LayoutTable[]): AppState =>
  ({ ...state, layout: { tables, closed: state.layout!.closed } });

export const moveTable = (state: AppState, id: string, target: { x: number; y: number }, reach?: number): AppState =>
  withTables(state, state.layout!.tables.map((t) =>
    (t.id === id ? { ...t, ...snapTable(state.layout!.tables, id, target, reach) } : t)));

/** Change la taille ou la forme. Les tables collées suivent. */
export const resizeTable = (state: AppState, next: LayoutTable): AppState =>
  withTables(state, replaceTable(state.layout!.tables, next));

export const renameTable = (state: AppState, id: string, name: string): AppState =>
  withTables(state, state.layout!.tables.map((t) => (t.id === id ? { ...t, name } : t)));

export function removeTable(state: AppState, id: string): AppState {
  const { tables, closed } = state.layout!;
  if (tables.length === 1) return singleTable(state);
  return {
    ...state,
    layout: { tables: tables.filter((t) => t.id !== id), closed: closed.filter((s) => !s.startsWith(`${id}:`)) },
    guests: state.guests.map(({ table, ...g }) => (table && table !== id ? { ...g, table } : g)),
  };
}

/** Revient à une seule table, ajustée au nombre d'invités. */
export function singleTable(state: AppState): AppState {
  const { layout: _, ...rest } = state;
  return { ...rest, guests: state.guests.map(({ table: __, ...g }) => g) };
}

export function toggleSlot(state: AppState, slot: string): AppState {
  const { tables, closed } = state.layout!;
  return {
    ...state,
    layout: { tables, closed: closed.includes(slot) ? closed.filter((s) => s !== slot) : [...closed, slot] },
  };
}
