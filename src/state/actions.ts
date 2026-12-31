import { DEFAULT_SETTINGS } from '../affinity.ts';
import { count } from '../text.ts';
import type { LayoutTable } from '../types.ts';
import { editPair } from './derived.ts';
import {
  addGuests as withGuests, AUTO_TABLE, extendLayout, lastIds, layoutSlots, LIMITS, moveTable as withMovedTable, pairKey, reconcile,
  removeGuest as withoutGuest, removeTable as withoutTable, renameTable as withTableName, resizeTable as withResizedTable, samePair,
  setLock as withLock, singleTable as withSingleTable, splitNames, toggleSlot as withToggledSlot,
  type AppState, type GuestEntry, type Lost, type Pair, type TableKind,
} from './model.ts';
import { readGuest, readPair } from './parse.ts';

/** Résultat d'une action. L'état est toujours cohérent et enregistrable. */
export interface Step {
  state: AppState;
  /** Verrous et repères effacés parce que leur siège a disparu. */
  lost: Lost;
  /** Phrase à afficher si la modification a été refusée, en tout ou en partie. */
  refused?: string;
}
export type Action = (state: AppState) => Step;

const nothingLost = (): Lost => ({ locks: [], accessibleSeats: [], kitchenSeats: [] });
const refuse = (state: AppState, refused: string): Step => ({ state, lost: nothingLost(), refused });

/** Raison de refuser un agencement, ou `undefined`. Ce qui dépassait déjà avant reste accepté. */
function layoutProblem(previous: AppState, { layout }: AppState): string | undefined {
  if (!layout || layout === previous.layout) return undefined;
  const { tables } = layout;
  const old = previous.layout?.tables ?? [];
  if (tables.some((t) => t.id === AUTO_TABLE)) return 'Cet identifiant de table est réservé.';
  if (tables.length > LIMITS.tables && tables.length > old.length) return `Un plan compte ${LIMITS.tables} tables au maximum.`;
  const sizeOf = (t: LayoutTable) => (t.shape === 'round' ? t.seats : 2 * (t.across + t.down));
  const total = (list: LayoutTable[]) => list.reduce((sum, t) => sum + sizeOf(t), 0);
  for (const t of tables) {
    const before = old.find((x) => x.id === t.id);
    if (before === t) continue;
    if (!Number.isFinite(t.x) || !Number.isFinite(t.y)) return 'Cette position est impossible.';
    const inRange = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n <= max;
    if (t.shape === 'round' ? !inRange(t.seats, LIMITS.round) : !inRange(t.across, LIMITS.side) || !inRange(t.down, LIMITS.side)) {
      return t.shape === 'round' ? `Une table ronde compte ${LIMITS.round} places au maximum.`
        : `Un côté de table compte ${LIMITS.side} places au maximum.`;
    }
  }
  if (previous.layout && total(tables) > LIMITS.seats && total(tables) > total(old)) return `Un plan compte ${LIMITS.seats} places au maximum.`;
  const slots = layoutSlots(layout);
  const before = previous.layout ? layoutSlots(previous.layout) : [];
  const empty = tables.find((t) => !slots.some((s) => s.table === t.id)
    && (!old.some((x) => x.id === t.id) || before.some((s) => s.table === t.id)));
  return empty && `${empty.name.trim() || 'Cette table'} n'aurait plus aucune place : il en faut au moins une.`;
}

/** Retire les relations, verrous et tables imposées qui ne désignent plus rien. */
function prune(state: AppState): AppState {
  const ids = new Set(state.guests.map((g) => g.id));
  const seen = new Set<string>();
  const pairs = state.pairs.filter((p) => {
    const key = pairKey(p);
    if (p.a === p.b || !ids.has(p.a) || !ids.has(p.b) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const locks = state.locks.filter((l) => ids.has(l.guest));
  const known = (g: GuestEntry) => g.table === undefined || state.layout?.tables.some((t) => t.id === g.table);
  return {
    ...state,
    // Garder les mêmes tableaux quand rien ne change, pour ne pas tout redessiner.
    pairs: pairs.length < state.pairs.length ? pairs : state.pairs,
    locks: locks.length < state.locks.length ? locks : state.locks,
    guests: state.guests.every(known) ? state.guests : state.guests.map((g) => {
      if (known(g)) return g;
      const { table: _, ...rest } = g;
      return rest;
    }),
  };
}

/** N'enregistre la numérotation que si elle ne se retrouve pas dans l'état lui-même. */
export function keepIds(previous: AppState, next: AppState): AppState {
  const [before, own] = [lastIds(previous), lastIds(next)];
  const last = { guest: Math.max(before.guest, own.guest), table: Math.max(before.table, own.table) };
  const { last: _, ...rest } = next;
  const implied = lastIds(rest);
  if (last.guest === implied.guest && last.table === implied.table) return next.last ? rest : next;
  return next.last?.guest === last.guest && next.last.table === last.table ? next : { ...next, last };
}

/**
 * Transforme une modification libre en action : limites, références, verrous et
 * identifiants sont vérifiés ici. `next` garde la numérotation des sièges de `previous`.
 */
function step(previous: AppState, next: AppState): Step {
  if (next === previous) return { state: previous, lost: nothingLost() };
  const problem = next.guests.length > LIMITS.guests && next.guests.length > previous.guests.length
    ? `Un plan compte ${LIMITS.guests} invités au maximum.` : layoutProblem(previous, next);
  if (problem) return refuse(previous, problem);
  const { state, lost } = reconcile(previous, prune(next));
  return { state: keepIds(previous, state), lost };
}

/** Pour une modification sans action dédiée. Le contenu des fiches n'est pas vérifié. */
export const raw = (change: (state: AppState) => AppState): Action => (s) => step(s, change(s));

// -------------------------------------------------------------------- Invités

/** Ajoute un nom ou une liste collée. Au-delà de la limite, les derniers noms sont refusés. */
export const addGuests = (text: string): Action => (s) => {
  const names = splitNames(text);
  const room = Math.max(0, LIMITS.guests - s.guests.length);
  const result = room === 0 || names.length === 0 ? { state: s, lost: nothingLost() } : step(s, withGuests(s, names.slice(0, room).join('\n')));
  const extra = names.length - room;
  return extra <= 0 ? result : {
    ...result, refused: `${count(extra, "nom n'a pas été ajouté", "noms n'ont pas été ajoutés")} : un plan compte ${LIMITS.guests} invités au maximum.`,
  };
};

export const removeGuest = (id: string): Action => (s) => (s.guests.some((g) => g.id === id) ? step(s, withoutGuest(s, id)) : step(s, s));

/** Modifie une fiche. `undefined` efface un champ. `table` impose une table. */
export const patchGuest = (id: string, patch: Partial<Omit<GuestEntry, 'id'>>): Action => (s) => {
  const guest = s.guests.find((g) => g.id === id);
  if (!guest) return step(s, s);
  const repairs: string[] = [];
  const next = readGuest({ ...guest, ...patch }, id, repairs);
  if (repairs.length > 0) return refuse(s, repairs[0]!);
  return step(s, { ...s, guests: s.guests.map((g) => (g === guest ? next : g)) });
};

// ------------------------------------------------------------------ Relations

/** Crée ou modifie une relation, y compris une relation affichée comme automatique. */
export const patchPair = (pair: Pair, patch: Partial<Omit<Pair, 'a' | 'b'>> = {}): Action => (s) => {
  const known = (id: string) => s.guests.some((g) => g.id === id);
  if (pair.a === pair.b || !known(pair.a) || !known(pair.b)) return refuse(s, 'Une relation réunit deux invités différents.');
  const changed = editPair(s, pair, patch);
  const repairs: string[] = [];
  const pairs = changed.pairs.map((p) => (samePair(p, pair) ? readPair({ ...p }, p.a, p.b, 'Relation', repairs) : p));
  return repairs.length > 0 ? refuse(s, repairs[0]!) : step(s, { ...s, pairs });
};

/** Supprime ce qui a été saisi. Une relation déduite redevient automatique. */
export const removePair = (a: string, b: string): Action => (s) =>
  (s.pairs.some((p) => samePair(p, { a, b })) ? step(s, { ...s, pairs: s.pairs.filter((p) => !samePair(p, { a, b })) }) : step(s, s));

// --------------------------------------------------------------------- Places

const isSeat = (s: AppState, seat: number) => Number.isInteger(seat) && seat >= 0
  && seat < (s.layout ? layoutSlots(s.layout).length : s.guests.length);

/** Réserve un siège à une personne, ou le libère si `guest` est absent. */
export const setLock = (seat: number, guest: string | undefined): Action => (s) =>
  (isSeat(s, seat) ? step(s, withLock(s, seat, guest)) : step(s, s));

/** Réserve à chacun la place qu'il occupe dans ce plan. `seats` : `plan.seats`. */
export const freezePlan = (seats: readonly (string | null)[]): Action => (s) =>
  step(s, { ...s, locks: seats.flatMap((guest, seat) => (guest !== null && isSeat(s, seat) ? [{ guest, seat }] : [])) });

/** Libère toutes les places réservées. */
export const clearLocks = (): Action => (s) => step(s, s.locks.length > 0 ? { ...s, locks: [] } : s);

/** Repère une place comme facile d'accès ou proche de la cuisine. */
export const markSeat = (mark: 'accessibleSeats' | 'kitchenSeats', seat: number, on: boolean): Action => (s) =>
  (!isSeat(s, seat) || s[mark].includes(seat) === on ? step(s, s)
    : step(s, { ...s, [mark]: on ? [...s[mark], seat] : s[mark].filter((x) => x !== seat) }));

// --------------------------------------------------------------------- Tables

/** Forme de la table unique. Sans effet visible s'il y a un assemblage. */
export const setShape = (shape: AppState['shape'], ends?: AppState['ends']): Action => (s) =>
  (s.shape === shape && (ends ?? s.ends) === s.ends ? step(s, s) : step(s, { ...s, shape, ends: ends ?? s.ends }));

/** Ajoute une table à droite. Une table unique devient un assemblage. */
export const addTable = (kind: TableKind): Action => (s) => {
  if ((s.layout?.tables.length ?? 1) >= LIMITS.tables) return refuse(s, `Un plan compte ${LIMITS.tables} tables au maximum.`);
  const { state, lost } = extendLayout(s, kind);
  const problem = layoutProblem(s, state);
  return problem ? refuse(s, problem) : { state: keepIds(s, state), lost };
};

const onTable = (id: string, change: (s: AppState, table: LayoutTable) => AppState): Action => (s) => {
  const table = s.layout?.tables.find((t) => t.id === id);
  return step(s, table ? change(s, table) : s);
};

/** `reach` : portée de l'aimantage en centimètres, 0 pour un déplacement au clavier. */
export const moveTable = (id: string, target: { x: number; y: number }, reach?: number): Action =>
  (s) => (Number.isFinite(target.x) && Number.isFinite(target.y) ? onTable(id, (x) => withMovedTable(x, id, target, reach))(s)
    : refuse(s, 'Cette position est impossible.'));
/** Change la taille ou la forme. Les tables collées suivent. */
export const resizeTable = (next: LayoutTable): Action => onTable(next.id, (s) => {
  // Vérifier la taille avant de déplacer les tables voisines.
  const sized = { ...s, layout: { ...s.layout!, tables: s.layout!.tables.map((t) => (t.id === next.id ? next : t)) } };
  return layoutProblem(s, sized) ? sized : withResizedTable(s, next);
});
export const renameTable = (id: string, name: string): Action =>
  onTable(id, (s, t) => (t.name === name ? s : withTableName(s, id, name)));
/** Supprimer la dernière table revient à une table unique. */
export const removeTable = (id: string): Action => onTable(id, (s) => withoutTable(s, id));
/** Revient à une table ajustée au nombre d'invités. */
export const singleTable = (): Action => (s) => step(s, s.layout ? withSingleTable(s) : s);
/** Retire une place, ou la remet. `slot` : identifiant donné par `seatIds` ou `placeSlots`. */
export const toggleSlot = (slot: string): Action => (s) => step(s, s.layout ? withToggledSlot(s, slot) : s);

// ------------------------------------------------------------------- Réglages

export type SettingsPatch = Partial<Pick<AppState, 'weights' | 'lambda' | 'alternateSex' | 'useDerived'>>;
export const patchSettings = (patch: SettingsPatch): Action => (s) => {
  const next = { ...s, ...patch };
  return [next.lambda, ...Object.values(next.weights)].every((x) => Number.isFinite(x) && x >= 0)
    ? step(s, next) : refuse(s, 'Ce réglage doit être un nombre positif.');
};
export const resetSettings = (): Action => patchSettings({
  weights: { ...DEFAULT_SETTINGS.weights }, lambda: DEFAULT_SETTINGS.lambda, alternateSex: DEFAULT_SETTINGS.alternateSex,
});

/** Phrase qui dit ce qu'une action a effacé, ou `undefined`. */
export function describeLost({ lost, state }: Pick<Step, 'lost' | 'state'>): string | undefined {
  const names = lost.locks.map((l) => state.guests.find((g) => g.id === l.guest)?.name.trim() || 'Sans nom');
  const marks = lost.accessibleSeats.length + lost.kitchenSeats.length;
  const parts = [
    names.length > 0 && `${names.length > 1 ? 'Places réservées effacées' : 'Place réservée effacée'} : ${names.join(', ')}.`,
    marks > 0 && `${count(marks, 'repère de place effacé', 'repères de place effacés')}.`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' ') : undefined;
}
