import { assumedRelation, deriveKinship, inverseRole, type DerivedLink } from '../kin.ts';
import type { Constraint, Problem } from '../types.ts';
import { layoutSlots, pairKey, samePair, seatIds, stable, tableSpec, type AppState, type Pair } from './model.ts';

export { seatIds, seatingKey, tableSpec } from './model.ts';

/** Relation affichée : saisie, ou ajoutée automatiquement d'après les autres. */
export interface PairEntry {
  pair: Pair;
  /** Faux si la relation n'est pas enregistrée et suit les autres liens. */
  stored: boolean;
  /** Vrai si le lien de parenté vient d'une déduction. */
  derived: boolean;
}

/** Garde le dernier résultat tant que la clé ne change pas. */
function remember<K extends readonly unknown[], V>(): (key: K, compute: () => V) => V {
  let last: { key: K; value: V } | undefined;
  return (key, compute) => {
    if (!last || key.some((k, i) => !Object.is(k, last!.key[i]))) last = { key, value: compute() };
    return last.value;
  };
}

const linkCache = remember<[string], DerivedLink[]>();
/** La parenté ne dépend que des identifiants, des types et des rôles, pas des noms ni de l'entente. */
function kinship({ guests, pairs }: AppState): DerivedLink[] {
  const key = JSON.stringify([guests.map((g) => g.id), pairs.map((p) => [p.a, p.b, p.type, p.role])]);
  return linkCache([key], () => deriveKinship(guests, pairs));
}

const entryCache = remember<[Pair[], DerivedLink[]], PairEntry[]>();
/**
 * Toutes les relations, avec leur lien de parenté complété quand il se déduit.
 * Renvoie le même tableau tant que rien ne change : ne pas le modifier.
 */
export function pairEntries(state: AppState): PairEntry[] {
  const links = kinship(state);
  return entryCache([state.pairs, links], () => {
    const linked = new Set(links.map(pairKey));
    const stored = new Map(state.pairs.map((p) => [pairKey(p), p]));
    return [
      ...state.pairs.filter((p) => !linked.has(pairKey(p))).map((pair): PairEntry => ({ pair, stored: true, derived: false })),
      ...links.map((l): PairEntry => {
        const pair = stored.get(pairKey(l));
        if (!pair) return { pair: pairFromLink(l), stored: false, derived: true };
        return { pair: { ...pair, role: pair.a === l.a ? l.role : inverseRole(l.role) }, stored: true, derived: true };
      }),
    ];
  });
}

/** Liens déduits : tous, et ceux dont la paire n'a pas été saisie. */
export function derivedLinks(state: AppState): { links: DerivedLink[]; added: DerivedLink[] } {
  const links = kinship(state);
  const known = new Set(state.pairs.map(pairKey));
  return { links, added: links.filter((l) => !known.has(pairKey(l))) };
}

/** Nombre de liens déduits qui n'existaient, ni saisis ni déduits, dans `previous`. */
export function newLinks(previous: AppState, next: AppState): number {
  if (previous.pairs === next.pairs) return 0;
  const before = new Set(pairEntries(previous).map((e) => pairKey(e.pair)));
  return derivedLinks(next).added.filter((l) => !before.has(pairKey(l))).length;
}

export function pairFromLink({ a, b, role }: DerivedLink): Pair {
  return { a, b, type: 'family', role, ...assumedRelation(role) };
}

/**
 * Modifie une relation affichée. Une relation automatique est alors enregistrée,
 * mais son lien reste déduit tant qu'il n'est pas choisi à la main.
 */
export function editPair(state: AppState, pair: Pair, patch: Partial<Pair>): AppState {
  if (state.pairs.some((p) => samePair(p, pair))) {
    return { ...state, pairs: state.pairs.map((p) => (samePair(p, pair) ? { ...p, ...patch } : p)) };
  }
  const { role: _, ...values } = pair;
  return { ...state, pairs: [...state.pairs, { ...values, ...patch }] };
}

/** Places utilisables, et combien il en manque ou combien resteront libres. */
export function capacity(state: AppState): { seats: number; missing: number; spare: number } {
  const seats = seatIds(state).length;
  const n = state.guests.length;
  return { seats, missing: Math.max(0, n - seats), spare: Math.max(0, seats - n) };
}

function tableConstraints({ guests, layout }: AppState): Constraint[] {
  if (!layout) return [];
  const slots = layoutSlots(layout);
  return guests.flatMap((g): Constraint[] => {
    const table = layout.tables.find((t) => t.id === g.table);
    if (!table) return [];
    const seats = slots.flatMap((s, i) => (s.table === table.id ? [i] : []));
    return [{ kind: 'zone', guest: g.id, seats, label: `à « ${table.name} »`, table: table.id }];
  });
}

export function toProblem(state: AppState): Problem {
  const constraints: Constraint[] = [
    ...state.pairs.flatMap((p): Constraint[] => (p.rule ? [{ kind: p.rule, a: p.a, b: p.b }] : [])),
    ...state.guests.flatMap((g): Constraint[] => (g.notAtEnd ? [{ kind: 'notAtEnd', guest: g.id }] : [])),
    ...tableConstraints(state),
    ...state.locks.map((l): Constraint => ({ kind: 'seat', ...l })),
  ];
  const { alternateSex, weights, lambda, seed } = state;
  return {
    guests: state.guests, constraints, table: tableSpec(state),
    relations: pairEntries(state).filter((e) => e.stored || state.useDerived).map((e) => e.pair),
    settings: { alternateSex, weights, lambda, seed },
  };
}

/**
 * Part de `solvingKey` qui peut changer le score d'un plan : ni les noms, ni les
 * précisions libres, ni les places réservées.
 */
export function scoringKey(state: Pick<AppState, 'pairs'> & Partial<AppState>): string {
  const { version: _, seed: __, last: ___, locks: ____, ...rest } = state;
  return stable({ ...rest, pairs: rest.pairs.map(({ link: _____, ...p }) => p) }, 'name');
}

const solvingKeys = new WeakMap<AppState, string>();
/** Tout ce dont dépend le calcul, sauf la graine. Deux états de même clé ont le même meilleur plan. */
export function solvingKey(state: AppState): string {
  let key = solvingKeys.get(state);
  if (key === undefined) {
    const { version: _, seed: __, last: ___, ...rest } = state;
    solvingKeys.set(state, key = stable(rest));
  }
  return key;
}
