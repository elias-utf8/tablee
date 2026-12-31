import { DEFAULT_SETTINGS, FORMULA, pairAffinity } from '../affinity.ts';
import type { NeighborExplanation, Plan, SolveResult } from '../types.ts';
import { pairEntries, scoringKey, solvingKey } from './derived.ts';
import { matchSeats, pairKey, seatIds, seatingKey, type AppState } from './model.ts';

/** Un résultat et l'état exact pour lequel il a été calculé. */
export interface Outcome {
  key: string;
  seating: string;
  result: SolveResult;
  /** Version de la règle de notation employée. */
  formula?: number;
  planIndex: number;
  /** Recherches supplémentaires faites sans amélioration : la prochaine essaiera une autre graine. */
  tries: number;
  /** L'utilisateur a choisi un autre plan que le premier. */
  held?: boolean;
  /** Une réservation a écarté des plans proposés : en chercher d'autres, sans toucher au plan affiché. */
  short?: boolean;
  /** Dernier vrai plan, quand `result` n'en contient pas : il reste affiché, estompé. */
  base?: Outcome;
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;

/** État pour lequel un résultat a été calculé, relu depuis sa clé. */
export const stateOf = (o: Outcome): AppState => JSON.parse(o.key) as AppState;

/** Résultat qui contient des plans, ou celui qui le précédait. */
export const withPlans = (o: Outcome | undefined): Outcome | undefined => (o?.result.status === 'ok' ? o : o?.base);
export const chosenPlan = (o: Outcome | undefined): Plan | undefined =>
  (o?.result.status === 'ok' ? o.result.plans[o.planIndex] : undefined);

/** Vérifie un résultat enregistré, puisqu'il sera affiché sans être recalculé. */
export function readOutcome(x: unknown): Outcome | undefined {
  try {
    if (!isObject(x) || typeof x.key !== 'string' || !isObject(x.result)) return undefined;
    const { result, planIndex, tries } = x;
    const state = JSON.parse(x.key) as AppState;
    if (x.seating !== seatingKey(state)) return undefined;
    const ids = new Set(state.guests.map((g) => g.id));
    const known = (id: unknown) => typeof id === 'string' && ids.has(id);
    const isPlan = (p: unknown) => isObject(p) && typeof p.score === 'number' && isObject(p.satisfaction)
      && Array.isArray(p.seats) && p.seats.length === seatIds(state).length && p.seats.every((id) => id === null || known(id))
      && new Set(p.seats.filter((id) => id !== null)).size === ids.size
      && Array.isArray(p.unmetNeeds) && p.unmetNeeds.every((u) => isObject(u) && known(u.guest))
      && [p.neighbors, p.across ?? []].every((list) => Array.isArray(list) && list.every((n) => isObject(n) && known(n.a) && known(n.b)
        && typeof n.affinity === 'number' && Array.isArray(n.reasons) && n.reasons.every((r) => isObject(r) && typeof r.label === 'string')));
    const valid = result.status === 'ok' ? Array.isArray(result.plans) && result.plans.length > 0 && result.plans.every(isPlan)
      : (result.status === 'impossible' && Array.isArray(result.conflicts) || result.status === 'undetermined') && typeof result.message === 'string';
    if (!valid) return undefined;
    const count = result.status === 'ok' ? (result.plans as unknown[]).length : 1;
    const natural = (n: unknown, max: number) => (Number.isInteger(n) && (n as number) >= 0 && (n as number) <= max ? n as number : 0);
    const base = result.status === 'ok' ? undefined : withPlans(readOutcome(x.base));
    // Noté avec une autre règle : le plan reste un point de départ, mais une clé qui ne
    // correspond à aucun repas le fait recalculer.
    const current = x.formula === FORMULA;
    const key = current ? x.key : JSON.stringify({ ...state, lambda: -1 });
    return {
      key, formula: FORMULA, seating: x.seating as string, result: result as unknown as SolveResult,
      planIndex: natural(planIndex, count - 1), tries: natural(tries, 1e6),
      ...(current && x.held === true && { held: true }), ...(x.short === true && { short: true }), ...(base && { base }),
    };
  } catch { return undefined; }
}

/**
 * Le même résultat pour un état qui ne peut pas l'avoir changé : noms corrigés, ou
 * places réservées à ceux qui les occupent déjà. `undefined` s'il faut recalculer.
 */
export function adapt(o: Outcome, state: AppState): Outcome | undefined {
  const plan = chosenPlan(o);
  if (o.result.status !== 'ok' || !plan || o.seating !== seatingKey(state)) return undefined;
  const before = stateOf(o);
  const holds = (p: Plan) => state.locks.every((l) => p.seats[l.seat] === l.guest);
  if (!holds(plan) || !before.locks.every((l) => state.locks.some((x) => x.guest === l.guest && x.seat === l.seat))
    || scoringKey(before) !== scoringKey(state)) return undefined;

  // Les raisons citent des noms : les réécrire pour les seuls voisins.
  const order = new Map(state.guests.map((g, i) => [g.id, i]));
  const relations = new Map(pairEntries(state).filter((e) => e.stored || state.useDerived).map((e) => [pairKey(e.pair), e.pair]));
  const settings = { ...DEFAULT_SETTINGS, weights: state.weights, alternateSex: state.alternateSex };
  const rename = <T extends NeighborExplanation>(n: T): T => {
    const [a, b] = [order.get(n.a)!, order.get(n.b)!].sort((x, y) => x - y) as [number, number];
    return { ...n, reasons: pairAffinity(state.guests[a]!, state.guests[b]!, relations.get(pairKey(n)), settings).reasons };
  };
  const relabel = (p: Plan): Plan => ({ ...p, neighbors: p.neighbors.map(rename), ...(p.across && { across: p.across.map(rename) }) });
  const plans = o.result.plans.filter(holds);
  const { held, short: _, ...rest } = o;
  const planIndex = plans.indexOf(plan);
  // Quand chacun a sa place réservée, il n'y a pas d'autre plan à proposer.
  const short = (o.short || plans.length < o.result.plans.length) && state.locks.length < state.guests.length;
  return {
    ...rest, key: solvingKey(state), planIndex, ...(held && planIndex > 0 && { held }), ...(short && { short }),
    result: {
      ...o.result, plans: plans.map(relabel),
      // Une image par symétrie d'un plan écarté pourrait encore convenir.
      optimal: o.result.optimal && plans[0] === o.result.plans[0],
    },
  };
}

/** Ajoute les plans trouvés à ceux qui restent. Le plan affiché ne change pas, même s'il n'est plus le premier. */
export function complete(o: Outcome, found: SolveResult): Outcome {
  const { short: _, held: __, ...rest } = o;
  const shown = chosenPlan(o);
  if (o.result.status !== 'ok' || found.status !== 'ok' || !shown) return rest;
  const same = (a: Plan, b: Plan) => Math.abs(a.score - b.score) < 1e-9 && movedGuests(a, b).length === 0;
  const others = [...o.result.plans, ...found.plans].filter((p) => p !== shown && !same(p, shown))
    .filter((p, i, all) => all.findIndex((q) => same(p, q)) === i)
    .sort((a, b) => b.score - a.score).slice(0, 2);
  // À score égal, le plan affiché passe devant.
  const plans = [shown, ...others].sort((a, b) => (Math.abs(b.score - a.score) < 1e-9 ? 0 : b.score - a.score));
  const planIndex = plans.indexOf(shown);
  return { ...rest, result: { ...found, plans }, planIndex, ...(planIndex > 0 && { held: true }) };
}

/**
 * Où s'assoient, dans `state`, les personnes du plan choisi. Les nouveaux invités et
 * ceux dont la place a disparu n'y figurent pas. `undefined` si rien ne se retrouve.
 */
export function carry(o: Outcome | undefined, state: AppState): (string | null)[] | undefined {
  const plan = chosenPlan(o);
  if (!o || !plan) return undefined;
  const before = stateOf(o);
  const names = new Map(state.guests.map((g) => [g.id, g.name]));
  const common = before.guests.filter((g) => names.has(g.id));
  // Un autre repas numérote aussi ses invités g1, g2… : ne pas confondre les personnes.
  if (common.length === 0 || common.filter((g) => names.get(g.id) === g.name).length * 2 < common.length) return undefined;
  const seats = new Array<string | null>(seatIds(state).length).fill(null);
  matchSeats(before, state).forEach((seat, i) => {
    const guest = plan.seats[i];
    if (seat !== undefined && guest && names.has(guest)) seats[seat] = guest;
  });
  return seats.some((id) => id !== null) ? seats : undefined;
}

/** Complète un plan reporté pour en faire un départ : réservations d'abord, puis les places restantes. */
export function completeStart(seats: readonly (string | null)[], state: AppState): (string | null)[] {
  const start = [...seats];
  for (const { guest, seat } of state.locks) {
    const from = start.indexOf(guest);
    if (from === seat) continue;
    // La personne qui occupait cette place prend celle qui se libère.
    if (from >= 0) start[from] = start[seat]!;
    start[seat] = guest;
  }
  const seated = new Set(start);
  const waiting = state.guests.filter((g) => !seated.has(g.id));
  return start.map((id) => id ?? waiting.shift()?.id ?? null);
}

/** Invités présents dans les deux plans dont l'entourage a changé. Les numéros de place ne comptent pas. */
export function movedGuests(before: Plan, after: Plan): string[] {
  const present = (p: Plan) => new Set(p.seats.filter((id) => id !== null));
  const [old, now] = [present(before), present(after)];
  const around = (p: Plan) => {
    const map = new Map<string, Set<string>>();
    const add = (a: string, b: string) => { if (old.has(b) && now.has(b)) map.set(a, (map.get(a) ?? new Set()).add(b)); };
    for (const { a, b } of p.neighbors) { add(a, b); add(b, a); }
    return map;
  };
  const [was, is] = [around(before), around(after)];
  return [...now].filter((id) => old.has(id)).filter((id) => {
    const [x, y] = [was.get(id) ?? new Set(), is.get(id) ?? new Set()];
    return x.size !== y.size || [...x].some((other) => !y.has(other));
  });
}
