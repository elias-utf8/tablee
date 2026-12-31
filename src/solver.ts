import { DEFAULT_SETTINGS, pairAffinity } from './affinity.ts';
import { buildTable, type Table } from './table.ts';
import { count } from './text.ts';
import { type AcrossExplanation,
  InputError,
  type Constraint, type Guest, type Need, type NeighborExplanation, type Plan, type Problem,
  type Reason, type Relation, type Settings, type SolveResult, type UnmetNeed,
} from './types.ts';

const EPSILON = 1e-12;
/** En dessous de ce niveau, un besoin pratique est signalé comme non satisfait. */
const NEED_THRESHOLD = 0.75;

/**
 * Forme numérique du problème. Un plan y est un tableau `guestAt` : l'indice de
 * l'invité assis à chaque siège. Chaque place libre est occupée par une personne
 * fictive, sans affinité, d'indice supérieur ou égal à `real`.
 */
export interface Model {
  /** Nombre de sièges, donc de personnes en comptant les fictives. */
  n: number;
  /** Nombre d'invités. */
  real: number;
  table: Table;
  guests: Guest[];
  constraints: Constraint[];
  settings: Settings;
  /** Affinités : `affinity[i * n + j]`. */
  affinity: Float64Array;
  reasons: Reason[][];
  /** Préférence de siège : `seatBias[i * n + s]`, négative ou nulle. */
  seatBias: Float64Array;
  /** Siège imposé à chaque invité, ou -1. */
  pinned: Int32Array;
  pairRules: { a: number; b: number; adjacent: 0 | 1 }[];
  /** Sièges permis : `allowed[i * n + s]`. */
  allowed: Uint8Array;
  /** Invités non fixés dont certains sièges sont exclus. */
  restricted: number[];
  /** Symétries des tables qui conservent aussi les préférences de siège. */
  symmetryGroups: number[][][];
}

// ---------------------------------------------------------------- Préparation

function checkRange(value: number | undefined, min: number, max: number, label: string): void {
  if (value !== undefined && !(value >= min && value <= max)) {
    throw new InputError(`${label} : valeur ${value} hors de l'intervalle [${min}, ${max}].`);
  }
}

const pairKey = (i: number, j: number, n: number) => Math.min(i, j) * n + Math.max(i, j);

export function buildModel(problem: Problem): Model {
  const { guests, relations = [], constraints = [] } = problem;
  const settings: Settings = { ...DEFAULT_SETTINGS, ...problem.settings };
  const table = buildTable(problem.table);
  const { n } = table;
  const real = guests.length;
  if (problem.table.shape === 'layout' ? n < real : n !== real) {
    throw new InputError(problem.table.shape === 'layout'
      ? `Il y a ${count(n, 'place')} pour ${count(real, 'invité')}.`
      : `La table a ${count(n, 'siège')} pour ${count(real, 'invité')} : les deux nombres doivent être égaux.`);
  }

  const indexOf = new Map(guests.map((g, i) => [g.id, i]));
  if (indexOf.size !== real) throw new InputError("Deux invités ont le même identifiant.");
  const lookup = (id: string): number => {
    const i = indexOf.get(id);
    if (i === undefined) throw new InputError(`Invité inconnu : « ${id} ».`);
    return i;
  };
  const lookupPair = (a: string, b: string): [number, number] => {
    const pair: [number, number] = [lookup(a), lookup(b)];
    if (pair[0] === pair[1]) throw new InputError(`Une paire doit réunir deux personnes différentes (« ${a} »).`);
    return pair;
  };

  for (const g of guests) {
    checkRange(g.age, 0, 150, `Âge de ${g.name}`);
    checkRange(g.extraversion, 0, 1, `Extraversion de ${g.name}`);
    checkRange(g.politics?.intensity, 0, 1, `Intensité politique de ${g.name}`);
    checkRange(g.socialClass, 1, 5, `Classe sociale de ${g.name}`);
  }
  const relationOf = new Map<number, Relation>();
  for (const r of relations) {
    const [i, j] = lookupPair(r.a, r.b);
    const label = `Relation entre ${guests[i]!.name} et ${guests[j]!.name}`;
    checkRange(r.closeness, 0, 1, `${label}, proximité`);
    checkRange(r.quality, -1, 1, `${label}, qualité`);
    checkRange(r.conflict, 0, 1, `${label}, conflit`);
    checkRange(r.bringTogether, 0, 1, `${label}, rapprochement`);
    if (relationOf.has(pairKey(i, j, n))) throw new InputError(`${label} : saisie deux fois.`);
    relationOf.set(pairKey(i, j, n), r);
  }

  const affinity = new Float64Array(n * n);
  const reasons = Array.from({ length: n * n }, (): Reason[] => []);
  for (let i = 0; i < real; i++) {
    for (let j = i + 1; j < real; j++) {
      const pair = pairAffinity(guests[i]!, guests[j]!, relationOf.get(pairKey(i, j, n)), settings);
      affinity[i * n + j] = affinity[j * n + i] = pair.value;
      reasons[i * n + j] = reasons[j * n + i] = pair.reasons;
    }
  }

  const seatBias = new Float64Array(n * n);
  guests.forEach((g, i) => {
    for (const need of new Set(g.needs)) {
      const feature = table.features[need];
      if (Math.max(...feature) <= 0) continue;
      for (let s = 0; s < n; s++) seatBias[i * n + s]! -= settings.needPenalty * (1 - feature[s]!);
    }
  });

  const pinned = new Int32Array(n).fill(-1);
  const pairRules: Model['pairRules'] = [];
  const allowed = new Uint8Array(n * n).fill(1);
  const restricted = new Set<number>();
  const exclude = (i: number, isExcluded: (s: number) => boolean) => {
    for (let s = 0; s < n; s++) if (isExcluded(s)) allowed[i * n + s] = 0;
  };
  for (const c of constraints) {
    if (c.kind === 'seat') {
      if (!Number.isInteger(c.seat) || c.seat < 0 || c.seat >= n) throw new InputError(`Siège inconnu : ${c.seat}.`);
      pinned[lookup(c.guest)] = c.seat;
      exclude(lookup(c.guest), (s) => s !== c.seat);
    } else if (c.kind === 'notAtEnd') {
      restricted.add(lookup(c.guest));
      exclude(lookup(c.guest), (s) => table.features.tableEnd[s]! > 0);
    } else if (c.kind === 'zone') {
      restricted.add(lookup(c.guest));
      exclude(lookup(c.guest), (s) => !c.seats.includes(s));
    } else {
      const [a, b] = lookupPair(c.a, c.b);
      pairRules.push({ a, b, adjacent: c.kind === 'together' ? 1 : 0 });
    }
  }

  const symmetryGroups = table.symmetryGroups.map((group) => group.filter((p) =>
    guests.every((_, i) => p.every((t, s) => Math.abs(seatBias[i * n + s]! - seatBias[i * n + t]!) < 1e-9))));

  return {
    n, real, table, guests, constraints, settings, affinity, reasons, seatBias, pinned, pairRules,
    allowed, restricted: [...restricted].filter((i) => pinned[i]! < 0), symmetryGroups,
  };
}

// ---------------------------------------------------------------------- Score

/** Plus petite valeur parmi les `count` premières, donc sans les personnes fictives. */
const minimum = (values: Float64Array, count: number): number => {
  let min = Infinity;
  for (let i = 0; i < count; i++) if (values[i]! < min) min = values[i]!;
  return min;
};

/** Calcul complet du score, sans incrément. */
export function evaluate(model: Model, guestAt: ArrayLike<number>): { score: number; satisfaction: Float64Array } {
  const { n, real, table: { w }, affinity, seatBias, settings } = model;
  const satisfaction = new Float64Array(n);
  let total = 0;
  for (let s = 0; s < n; s++) {
    const i = guestAt[s]!;
    satisfaction[i]! += seatBias[i * n + s]!;
    total += seatBias[i * n + s]!;
    for (let t = s + 1; t < n; t++) {
      const j = guestAt[t]!;
      const x = w[s * n + t]! * affinity[i * n + j]!;
      satisfaction[i]! += x;
      satisfaction[j]! += x;
      total += x;
    }
  }
  return { score: total + settings.lambda * minimum(satisfaction, real), satisfaction };
}

export function isFeasible(model: Model, guestAt: ArrayLike<number>): boolean {
  const { n, table: { adjacent }, allowed, pairRules } = model;
  const seatOf = new Int32Array(n);
  for (let s = 0; s < n; s++) seatOf[guestAt[s]!] = s;
  return seatOf.every((s, i) => allowed[i * n + s] === 1)
    && pairRules.every((r) => adjacent[seatOf[r.a]! * n + seatOf[r.b]!] === r.adjacent);
}

/** Plan modifiable par échanges, dont le score est tenu à jour de façon incrémentale. */
export class SwapState {
  readonly guestAt: Int32Array;
  readonly seatOf: Int32Array;
  score: number;
  violations: number;
  /** Résultat du dernier `propose`. */
  nextScore = 0;
  nextViolations = 0;
  private total: number;
  private nextTotal = 0;
  private u: Float64Array;
  private nextU: Float64Array;
  private readonly model: Model;

  constructor(model: Model, guestAt: ArrayLike<number>) {
    this.model = model;
    this.guestAt = Int32Array.from(guestAt);
    this.seatOf = new Int32Array(model.n);
    this.guestAt.forEach((g, s) => { this.seatOf[g] = s; });
    const { score, satisfaction } = evaluate(model, guestAt);
    this.u = satisfaction;
    this.nextU = new Float64Array(model.n);
    this.score = score;
    this.total = score - model.settings.lambda * minimum(satisfaction, model.real);
    this.violations = this.countViolations();
  }

  private countViolations(): number {
    const { n, table: { adjacent }, pairRules, allowed, restricted } = this.model;
    let count = 0;
    for (const i of restricted) if (!allowed[i * n + this.seatOf[i]!]) count++;
    for (const r of pairRules) {
      if (adjacent[this.seatOf[r.a]! * n + this.seatOf[r.b]!] !== r.adjacent) count++;
    }
    return count;
  }

  private exchange(i: number, j: number): void {
    const si = this.seatOf[i]!;
    const sj = this.seatOf[j]!;
    this.seatOf[i] = sj;
    this.seatOf[j] = si;
    this.guestAt[si] = j;
    this.guestAt[sj] = i;
  }

  /** Évalue l'échange de `i` et `j` sans le retenir. */
  propose(i: number, j: number): void {
    const { n, real, table: { w }, affinity, seatBias, settings, pairRules, restricted } = this.model;
    const { u, nextU, seatOf } = this;
    const si = seatOf[i]!;
    const sj = seatOf[j]!;
    const biasI = seatBias[i * n + sj]! - seatBias[i * n + si]!;
    const biasJ = seatBias[j * n + si]! - seatBias[j * n + sj]!;
    let deltaI = biasI;
    let deltaJ = biasJ;
    let total = this.total + biasI + biasJ;
    let min = Infinity;
    // Seules les paires contenant i ou j changent, et la paire (i, j) garde son poids.
    for (let k = 0; k < n; k++) {
      if (k === i || k === j) continue;
      const sk = seatOf[k]!;
      const dw = w[sj * n + sk]! - w[si * n + sk]!;
      let uk = u[k]!;
      if (dw !== 0) {
        const di = affinity[i * n + k]! * dw;
        const dj = affinity[j * n + k]! * dw;
        deltaI += di;
        deltaJ -= dj;
        uk += di - dj;
        total += di - dj;
      }
      nextU[k] = uk;
      if (uk < min && k < real) min = uk;
    }
    nextU[i] = u[i]! + deltaI;
    nextU[j] = u[j]! + deltaJ;
    if (i < real) min = Math.min(min, nextU[i]!);
    if (j < real) min = Math.min(min, nextU[j]!);
    this.nextTotal = total;
    this.nextScore = total + settings.lambda * min;
    this.nextViolations = 0;
    if (pairRules.length + restricted.length > 0) {
      this.exchange(i, j);
      this.nextViolations = this.countViolations();
      this.exchange(i, j);
    }
  }

  /** Retient l'échange évalué par le dernier `propose(i, j)`. */
  commit(i: number, j: number): void {
    this.exchange(i, j);
    [this.u, this.nextU] = [this.nextU, this.u];
    this.total = this.nextTotal;
    this.score = this.nextScore;
    this.violations = this.nextViolations;
  }
}

// ------------------------------------------------------------------ Symétries

/** Identifiant commun à tous les plans équivalents par symétrie. */
export function canonicalKey(model: Model, guestAt: ArrayLike<number>): string {
  const { n, real, symmetryGroups } = model;
  // Les places libres sont interchangeables.
  let best = Array.from(guestAt, (g) => Math.min(g, real));
  // Chaque groupe ne déplace que ses propres sièges : on peut les traiter l'un après l'autre.
  for (const group of symmetryGroups) {
    const start = best;
    for (const p of group) {
      const image = new Array<number>(n);
      for (let s = 0; s < n; s++) image[p[s]!] = start[s]!;
      let s = 0;
      while (s < n && image[s] === best[s]) s++;
      if (s < n && image[s]! < best[s]!) best = image;
    }
  }
  return best.join();
}

export interface Candidate { score: number; guestAt: number[]; key: string }

/** Les meilleurs plans rencontrés, sans doublon par symétrie. */
class TopPlans {
  readonly items: Candidate[] = [];
  private readonly model: Model;
  constructor(model: Model) { this.model = model; }

  /** Score à dépasser pour entrer dans le classement. */
  get threshold(): number {
    const { planCount } = this.model.settings;
    return this.items.length < planCount ? -Infinity : this.items[planCount - 1]!.score + EPSILON;
  }

  /** Renvoie vrai si le plan est nouveau et entre dans le classement. */
  add(score: number, guestAt: ArrayLike<number>): boolean {
    if (score <= this.threshold) return false;
    const key = canonicalKey(this.model, guestAt);
    if (this.items.some((c) => c.key === key)) return false;
    this.items.push({ score, guestAt: Array.from(guestAt), key });
    this.items.sort((a, b) => b.score - a.score);
    this.items.length = Math.min(this.items.length, this.model.settings.planCount);
    return true;
  }
}

// ---------------------------------------------------------------- Contraintes

/**
 * Cherche un plan qui respecte ces contraintes, par retour arrière sur les seules
 * personnes concernées (les autres peuvent occuper n'importe quel siège restant).
 */
export function findFeasible(
  model: Model, constraints: Constraint[] = model.constraints,
): number[] | 'impossible' | 'undetermined' {
  const { n, table: { adjacent, features }, guests, settings } = model;
  const indexOf = new Map(guests.map((g, i) => [g.id, i]));
  const allowed = new Map<number, Set<number>>();
  const links = new Map<number, { other: number; adjacent: 0 | 1 }[]>();
  const involve = (i: number) => {
    if (!allowed.has(i)) {
      allowed.set(i, new Set(Array.from({ length: n }, (_, s) => s)));
      links.set(i, []);
    }
  };
  for (const c of constraints) {
    if (c.kind === 'seat') {
      const i = indexOf.get(c.guest)!;
      involve(i);
      const seats = allowed.get(i)!;
      allowed.set(i, new Set(seats.has(c.seat) ? [c.seat] : []));
    } else if (c.kind === 'notAtEnd' || c.kind === 'zone') {
      const i = indexOf.get(c.guest)!;
      involve(i);
      allowed.set(i, new Set([...allowed.get(i)!]
        .filter((s) => (c.kind === 'zone' ? c.seats.includes(s) : !features.tableEnd[s]))));
    } else {
      const a = indexOf.get(c.a)!;
      const b = indexOf.get(c.b)!;
      const wanted = c.kind === 'together' ? 1 : 0;
      involve(a);
      involve(b);
      links.get(a)!.push({ other: b, adjacent: wanted });
      links.get(b)!.push({ other: a, adjacent: wanted });
    }
  }

  // Sans même regarder les voisins, y a-t-il assez de sièges permis pour chacun ?
  // Ce couplage évite d'essayer toutes les permutations quand une table est trop petite.
  const taken = new Map<number, number>();
  const assign = (i: number, tried: Set<number>): boolean => {
    for (const s of allowed.get(i)!) {
      if (tried.has(s)) continue;
      tried.add(s);
      if (!taken.has(s) || assign(taken.get(s)!, tried)) { taken.set(s, i); return true; }
    }
    return false;
  };
  for (const i of allowed.keys()) if (!assign(i, new Set())) return 'impossible';

  const seatOf = new Int32Array(n).fill(-1);
  const guestAt = new Array<number>(n).fill(-1);
  const waiting = new Set(allowed.keys());
  // À 10 convives ou moins, la recherche va toujours au bout.
  let budget = n <= 10 ? Infinity : settings.feasibilityBudget;

  const options = (i: number): number[] => [...allowed.get(i)!].filter((s) => guestAt[s] === -1
    && links.get(i)!.every(({ other, adjacent: wanted }) =>
      seatOf[other]! < 0 || adjacent[s * n + seatOf[other]!] === wanted));

  const search = (): boolean => {
    if (waiting.size === 0) return true;
    // Commencer par la personne qui a le moins de sièges possibles.
    let guest = -1;
    let seats: number[] = [];
    for (const i of waiting) {
      const candidate = options(i);
      if (guest < 0 || candidate.length < seats.length
        || (candidate.length === seats.length && links.get(i)!.length > links.get(guest)!.length)) {
        guest = i;
        seats = candidate;
      }
    }
    waiting.delete(guest);
    for (const s of seats) {
      if (--budget < 0) break;
      seatOf[guest] = s;
      guestAt[s] = guest;
      if (search()) return true;
      seatOf[guest] = -1;
      guestAt[s] = -1;
    }
    waiting.add(guest);
    return false;
  };

  if (!search()) return budget < 0 ? 'undetermined' : 'impossible';
  const free = Array.from({ length: n }, (_, i) => i).filter((i) => !allowed.has(i));
  return guestAt.map((i) => (i >= 0 ? i : free.pop()!));
}

function describe(model: Model, c: Constraint): string {
  const name = (id: string) => model.guests.find((g) => g.id === id)!.name;
  if (c.kind === 'seat') return `${name(c.guest)} à la place n° ${c.seat + 1}`;
  if (c.kind === 'notAtEnd') return `${name(c.guest)} jamais en bout de table`;
  if (c.kind === 'zone') return `${name(c.guest)} ${c.label}`;
  return c.kind === 'together'
    ? `${name(c.a)} à côté de ${name(c.b)}`
    : `${name(c.a)} jamais à côté de ${name(c.b)}`;
}

/** Contradictions simples, qui méritent un message précis. */
function directConflict(model: Model): { conflicts: Constraint[]; message: string } | undefined {
  const { constraints, n, table: { adjacent, features }, guests } = model;
  const name = (id: string) => guests.find((g) => g.id === id)!.name;
  for (const [k, c] of constraints.entries()) {
    for (const d of constraints.slice(k + 1)) {
      if (c.kind === 'seat' && d.kind === 'seat') {
        if (c.guest === d.guest && c.seat !== d.seat) {
          return { conflicts: [c, d], message: `${name(c.guest)} ne peut pas occuper deux places à la fois (n° ${c.seat + 1} et n° ${d.seat + 1}).` };
        }
        if (c.guest !== d.guest && c.seat === d.seat) {
          return { conflicts: [c, d], message: `${name(c.guest)} et ${name(d.guest)} sont fixés à la même place (n° ${c.seat + 1}).` };
        }
      } else if ('a' in c && 'a' in d && c.kind !== d.kind
        && ((c.a === d.a && c.b === d.b) || (c.a === d.b && c.b === d.a))) {
        return { conflicts: [c, d], message: `${name(c.a)} et ${name(c.b)} doivent être à la fois côte à côte et séparés.` };
      }
    }
  }

  // Trop de personnes pour les places de côté : à vérifier par un simple compte,
  // car la recherche essaierait toutes les permutations.
  const zones = new Map<string, Extract<Constraint, { kind: 'zone' }>[]>();
  for (const c of constraints) {
    if (c.kind !== 'zone') continue;
    const zone = c.table ?? c.seats.join();
    zones.set(zone, [...(zones.get(zone) ?? []), c]);
  }
  for (const members of zones.values()) {
    const { label, seats: { length: size } } = members[0]!;
    if (members.length <= size) continue;
    return {
      conflicts: members.slice(0, size + 1),
      message: `${count(members.length, 'personne doit', 'personnes doivent')} être ${label}, qui n'a ${size > 0 ? `que ${count(size, 'place')}` : 'aucune place'}.`,
    };
  }
  const notAtEnd = guests.filter((g) => constraints.some((c) => c.kind === 'notAtEnd' && c.guest === g.id));
  const sideSeats = features.tableEnd.filter((end) => !end).length;
  if (notAtEnd.length > sideSeats) {
    return {
      conflicts: notAtEnd.slice(0, sideSeats + 1).map((g) => ({ kind: 'notAtEnd', guest: g.id })),
      message: `${count(notAtEnd.length, 'personne ne doit', 'personnes ne doivent')} jamais être en bout de table, mais il n'y a ${sideSeats > 0 ? `que ${count(sideSeats, 'place')}` : 'aucune place'} sur les côtés.`,
    };
  }

  let maxNeighbors = 0;
  for (let s = 0; s < n; s++) {
    let neighbors = 0;
    for (let t = 0; t < n; t++) neighbors += adjacent[s * n + t]!;
    maxNeighbors = Math.max(maxNeighbors, neighbors);
  }
  for (const g of guests) {
    const partners = new Map<string, Constraint>();
    for (const c of constraints) {
      if (c.kind !== 'together' || (c.a !== g.id && c.b !== g.id)) continue;
      const partner = c.a === g.id ? c.b : c.a;
      if (!partners.has(partner)) partners.set(partner, c);
    }
    if (partners.size > maxNeighbors) {
      return {
        conflicts: [...partners.values()].slice(0, maxNeighbors + 1),
        message: `${g.name} doit être à côté de ${count(partners.size, 'personne')}, mais un siège de cette table ${maxNeighbors > 0 ? `a au plus ${count(maxNeighbors, 'voisin')}` : "n'a aucun voisin"}.`,
      };
    }
  }
  return undefined;
}

/** Retire les contraintes une à une pour ne garder qu'un ensemble minimal incompatible. */
function minimalConflict(model: Model): Constraint[] {
  let kept = model.constraints;
  for (const c of model.constraints) {
    const without = kept.filter((d) => d !== c);
    if (findFeasible(model, without) === 'impossible') kept = without;
  }
  return kept;
}

// ----------------------------------------------------------------- Recherches

/** Parcourt tous les plans valides, à une symétrie près. */
export function searchExhaustive(model: Model): Candidate[] {
  const { n, real, table: { w, adjacent }, affinity, seatBias, pinned, pairRules, allowed, settings, symmetryGroups } = model;
  const top = new TopPlans(model);

  /** 0 : libre, 1 : obligatoirement voisins, 2 : jamais voisins. */
  const rule = new Uint8Array(n * n);
  const ruleCount = new Int32Array(n);
  for (const r of pairRules) {
    rule[r.a * n + r.b] = rule[r.b * n + r.a] = r.adjacent ? 1 : 2;
    ruleCount[r.a]!++;
    ruleCount[r.b]!++;
  }
  const order = Array.from({ length: real }, (_, i) => i).sort((a, b) =>
    Number(pinned[b]! >= 0) - Number(pinned[a]! >= 0) || ruleCount[b]! - ruleCount[a]! || a - b);

  // La première personne libre n'essaie qu'un siège par classe de symétrie, en ne
  // comptant que les symétries qui respectent les sièges permis à chacun.
  const free = order.filter((g) => pinned[g]! < 0).length;
  const usable = symmetryGroups.flat().filter((p) =>
    order.every((g) => p.every((t, s) => allowed[g * n + s] === allowed[g * n + t])));
  const allSeats = Array.from({ length: n }, (_, s) => s);
  const seatsAt = order.map((g, depth) => allSeats.filter((s) => allowed[g * n + s]
    && (depth !== real - free || usable.every((p) => p[s]! >= s))));

  const seatOf = new Int32Array(n);
  const guestAt = new Int32Array(n).fill(-1);
  /** Satisfactions partielles, une ligne par profondeur. */
  const levels = Array.from({ length: real + 1 }, () => new Float64Array(n));

  const visit = (depth: number, total: number): void => {
    const u = levels[depth]!;
    if (depth === real) {
      const score = total + settings.lambda * minimum(u, real);
      if (score > top.threshold) {
        let empty = real;
        top.add(score, guestAt.map((g) => (g < 0 ? empty++ : g)));
      }
      return;
    }
    const g = order[depth]!;
    const next = levels[depth + 1]!;
    seats: for (const s of seatsAt[depth]!) {
      if (guestAt[s] !== -1) continue;
      for (let k = 0; k < depth; k++) {
        const r = rule[g * n + order[k]!]!;
        if (r !== 0 && adjacent[s * n + seatOf[order[k]!]!] !== (r === 1 ? 1 : 0)) continue seats;
      }
      next.set(u);
      let own = seatBias[g * n + s]!;
      let sum = total + own;
      for (let k = 0; k < depth; k++) {
        const h = order[k]!;
        const x = w[s * n + seatOf[h]!]! * affinity[g * n + h]!;
        next[h]! += x;
        own += x;
        sum += x;
      }
      next[g] = own;
      seatOf[g] = s;
      guestAt[s] = g;
      visit(depth + 1, sum);
      guestAt[s] = -1;
    }
  };
  visit(0, 0);
  return top.items;
}

/** Générateur pseudo-aléatoire à graine (mulberry32), dans [0, 1[. */
export function createRandom(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Recuit simulé avec relances. `start` doit respecter toutes les contraintes. */
export function searchAnnealing(model: Model, start: number[]): Candidate[] {
  const { settings: { annealing, lambda, seed }, pinned, real } = model;
  const top = new TopPlans(model);
  top.add(evaluate(model, start).score, start);
  const movable = start.filter((g) => pinned[g]! < 0);
  if (movable.length < 2) return top.items;

  const random = createRandom(seed);
  // Une violation est permise en chemin mais coûte cher. Les plans invalides ne
  // sont jamais retenus.
  const penalty = 3 * (1 + lambda);
  const cooling = (annealing.tEnd / annealing.tStart) ** (1 / Math.max(1, annealing.iterations - 1));

  for (let restart = 0; restart < annealing.restarts; restart++) {
    const state = new SwapState(model, start);
    let temperature = annealing.tStart;
    for (let step = 0; step < annealing.iterations; step++, temperature *= cooling) {
      const x = Math.floor(random() * movable.length);
      let y = Math.floor(random() * (movable.length - 1));
      if (y >= x) y++;
      const i = movable[x]!;
      const j = movable[y]!;
      if (i >= real && j >= real) continue;
      state.propose(i, j);
      const gain = state.nextScore - state.score - penalty * (state.nextViolations - state.violations);
      if (gain < 0 && random() >= Math.exp(gain / temperature)) continue;
      state.commit(i, j);
      if (state.violations === 0 && state.score > top.threshold) top.add(state.score, state.guestAt);
    }
  }

  // Dernière passe : tester tous les échanges autour des meilleurs plans.
  for (let improved = true; improved;) {
    improved = false;
    for (const { guestAt } of [...top.items]) {
      const state = new SwapState(model, guestAt);
      for (let x = 0; x < movable.length; x++) {
        for (let y = x + 1; y < movable.length; y++) {
          const i = movable[x]!;
          const j = movable[y]!;
          if (i >= real && j >= real) continue;
          state.propose(i, j);
          if (state.nextViolations > 0 || state.nextScore <= top.threshold) continue;
          const neighbor = [...guestAt];
          neighbor[state.seatOf[i]!] = j;
          neighbor[state.seatOf[j]!] = i;
          if (top.add(state.nextScore, neighbor)) improved = true;
        }
      }
    }
  }
  return top.items;
}

// --------------------------------------------------------------- Explications

function toPlan(model: Model, guestAt: number[]): Plan {
  const { n, real, table, guests, affinity, reasons } = model;
  const { score, satisfaction } = evaluate(model, guestAt);
  const neighbors: NeighborExplanation[] = [];
  const across: AcrossExplanation[] = [];
  const unmetNeeds: UnmetNeed[] = [];
  for (let s = 0; s < n; s++) {
    const i = guestAt[s]!;
    if (i >= real) continue;
    for (let t = s + 1; t < n; t++) {
      const j = guestAt[t]!;
      const weight = table.w[s * n + t]!;
      if (j >= real || (!table.adjacent[s * n + t] && weight < 0.01)) continue;
      const entry = { a: guests[i]!.id, b: guests[j]!.id, affinity: affinity[i * n + j]!, reasons: reasons[i * n + j]! };
      if (table.adjacent[s * n + t]) neighbors.push(entry);
      else across.push({ ...entry, weight });
    }
    for (const need of new Set(guests[i]!.needs)) {
      const feature = table.features[need];
      if (feature[s]! < NEED_THRESHOLD) {
        unmetNeeds.push({ guest: guests[i]!.id, need, unavailable: Math.max(...feature) <= 0 });
      }
    }
  }
  return {
    seats: guestAt.map((i) => guests[i]?.id ?? null),
    score,
    satisfaction: Object.fromEntries(guests.map((g, i) => [g.id, satisfaction[i]!])),
    neighbors,
    across: across.sort((x, y) => y.weight - x.weight),
    unmetNeeds,
  };
}

const nameIn = (guests: Guest[], id: string) => guests.find((g) => g.id === id)?.name ?? id;

/** Par exemple « Paul et Léa : intérêts communs, +0,6 ». */
export function formatNeighbors(e: NeighborExplanation, guests: Guest[]): string {
  const labels = e.reasons.slice(0, 2).map((r) => r.label).join(', ') || 'aucun critère marquant';
  const rounded = Math.round(e.affinity * 10) / 10;
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
  const value = Math.abs(rounded).toFixed(1).replace('.', ',');
  return `${nameIn(guests, e.a)} et ${nameIn(guests, e.b)} : ${labels}, ${sign}${value}`;
}

const NEED_LABELS: Record<Need, string> = {
  tableEnd: 'être en bout de table',
  mobility: "avoir une place facile d'accès",
  hearing: 'être au centre des conversations',
  leftHanded: 'ne pas avoir de voisin à gauche',
  kitchen: 'être près de la cuisine',
};

export function formatUnmetNeed(u: UnmetNeed, guests: Guest[]): string {
  const suffix = u.unavailable ? ' (aucun siège de cette table ne le permet)' : '';
  return `${nameIn(guests, u.guest)} : besoin non satisfait, ${NEED_LABELS[u.need]}${suffix}`;
}

// ------------------------------------------------------------- Plan de départ

/** Un écart plus petit vient des arrondis, pas d'un meilleur plan. */
const SAME_SCORE = 1e-9;

/** Forme numérique du plan de départ, s'il est complet et respecte les contraintes. */
function readStart(model: Model, seats: Problem['start']): number[] | undefined {
  const { n, real, guests } = model;
  if (seats?.length !== n) return undefined;
  const indexOf = new Map(guests.map((g, i) => [g.id, i]));
  let empty = real;
  const guestAt = seats.map((id) => (id === null ? empty++ : indexOf.get(id) ?? -1));
  return !guestAt.includes(-1) && new Set(guestAt).size === n && empty === n && isFeasible(model, guestAt) ? guestAt : undefined;
}

/** Image du plan par symétrie qui déplace le moins de monde par rapport à `start`. */
function alignWith(model: Model, start: number[], guestAt: number[]): number[] {
  const { real } = model;
  const kept = (plan: number[]) => plan.reduce((sum, g, s) => sum + (g < real && g === start[s] ? 1 : 0), 0);
  let best = guestAt;
  for (const group of model.symmetryGroups) {
    const from = best;
    for (const p of group) {
      const image = [...from];
      p.forEach((t, s) => { image[t] = from[s]!; });
      if (kept(image) > kept(best) && isFeasible(model, image)) best = image;
    }
  }
  return best;
}

/** Garde le plan de départ en tête, sauf si un autre est strictement meilleur. */
function preferStart(model: Model, start: number[], found: Candidate[]): Candidate[] {
  const { score } = evaluate(model, start);
  const key = canonicalKey(model, start);
  const others = found.filter((c) => c.key !== key).map((c) => ({ ...c, guestAt: alignWith(model, start, c.guestAt) }));
  const given = { score, guestAt: start, key };
  const ranked = others.length > 0 && others[0]!.score > score + SAME_SCORE
    ? [...others, given].sort((a, b) => b.score - a.score) : [given, ...others];
  return ranked.slice(0, model.settings.planCount);
}

// -------------------------------------------------------------- Point d'entrée

/** Lève `InputError` si les données saisies sont incohérentes. */
export function solve(problem: Problem): SolveResult {
  const model = buildModel(problem);
  const given = readStart(model, problem.start);
  // Un plan de départ valide prouve que les contraintes sont compatibles.
  const direct = given ? undefined : directConflict(model);
  if (direct) return { status: 'impossible', ...direct };

  const start = given ?? findFeasible(model);
  if (start === 'impossible') {
    const conflicts = minimalConflict(model);
    return {
      status: 'impossible',
      conflicts,
      message: `Ces contraintes sont incompatibles entre elles : ${conflicts.map((c) => describe(model, c)).join(' ; ')}.`,
    };
  }
  if (start === 'undetermined') {
    return {
      status: 'undetermined',
      message: "Aucun plan respectant toutes les contraintes n'a été trouvé dans le temps imparti. Il en existe peut-être un : essayez avec moins de contraintes.",
    };
  }

  // Les places libres multiplient les plans : comparer à une table pleine.
  const { n, real, settings: { exhaustiveUpTo } } = model;
  let plans = 1;
  let limit = 1;
  for (let k = 0; k < real; k++) plans *= n - k;
  for (let k = 2; k <= exhaustiveUpTo; k++) limit *= k;
  const exhaustive = real <= exhaustiveUpTo && plans <= limit;
  const found = exhaustive ? searchExhaustive(model) : searchAnnealing(model, start);
  return {
    status: 'ok',
    method: exhaustive ? 'exhaustive' : 'annealing',
    optimal: exhaustive,
    plans: (given ? preferStart(model, given, found) : found).map((c) => toPlan(model, c.guestAt)),
  };
}
