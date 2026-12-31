import { seatGraph } from './layout.ts';
import { InputError, type Need, type TableSpec } from './types.ts';

export interface Table {
  n: number;
  /** Poids de conversation entre sièges : `w[s * n + t]`. */
  w: Float64Array;
  /** 1 si les deux sièges sont voisins : `adjacent[s * n + t]`. */
  adjacent: Uint8Array;
  /** Pour chaque besoin, à quel point chaque siège y répond, de 0 à 1. */
  features: Record<Need, number[]>;
  /**
   * Permutations de sièges qui conservent `w` et le voisinage, par groupe de tables
   * collées. Chacune ne déplace que les sièges de son groupe.
   */
  symmetryGroups: number[][][];
}

const SEAT_WIDTH_M = 0.6;

/** (distance en mètres, poids). Le dernier point est à calibrer. */
const DISTANCE_WEIGHTS = [[0.6, 1], [0.9, 0.7], [1.08, 0.4], [1.8, 0]] as const;

export function weightForDistance(d: number): number {
  if (d <= DISTANCE_WEIGHTS[0][0]) return 1;
  for (let k = 1; k < DISTANCE_WEIGHTS.length; k++) {
    const [d0, w0] = DISTANCE_WEIGHTS[k - 1]!;
    const [d1, w1] = DISTANCE_WEIGHTS[k]!;
    if (d <= d1) return w0 + ((w1 - w0) * (d - d0)) / (d1 - d0);
  }
  return 0;
}

export function buildTable(spec: TableSpec): Table {
  const table = spec.shape === 'round' ? buildRound(spec.seats)
    : spec.shape === 'rect' ? buildRect(spec) : buildLayout(spec);
  table.features.mobility = marks(table.n, spec.accessibleSeats, 'accessibleSeats');
  table.features.kitchen = marks(table.n, spec.kitchenSeats, 'kitchenSeats');
  return table;
}

function checkCount(value: number, label: string, min: number, max = Infinity): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new InputError(`Table : ${label} invalide (${value}).`);
  }
}

function marks(n: number, seats: number[] | undefined, label: string): number[] {
  const out = new Array<number>(n).fill(0);
  for (const s of seats ?? []) {
    checkCount(s, `siège de ${label}`, 0, n - 1);
    out[s] = 1;
  }
  return out;
}

function finish(
  n: number,
  weight: (s: number, t: number) => number,
  isAdjacent: (s: number, t: number) => boolean,
  tableEnd: number[],
  leftHanded: number[],
  candidateGroups: number[][][],
): Table {
  const w = new Float64Array(n * n);
  const adjacent = new Uint8Array(n * n);
  for (let s = 0; s < n; s++) {
    for (let t = 0; t < n; t++) {
      if (s === t) continue;
      const adj = isAdjacent(s, t);
      adjacent[s * n + t] = adj ? 1 : 0;
      w[s * n + t] = adj ? 1 : weight(s, t);
    }
  }
  const reach = Array.from({ length: n }, (_, s) => {
    let sum = 0;
    for (let t = 0; t < n; t++) sum += w[s * n + t]!;
    return sum;
  });
  const best = Math.max(...reach);
  // Arrondi : l'ordre des additions ne doit pas distinguer deux sièges équivalents.
  const hearing = reach.map((r) => (best > 0 ? Math.round((r / best) * 1e9) / 1e9 : 1));

  const symmetryGroups = candidateGroups.map((candidates) => {
    const seen = new Set<string>();
    return candidates.filter((p) => {
      const key = p.join();
      if (seen.has(key)) return false;
      seen.add(key);
      for (let s = 0; s < n; s++) {
        for (let t = 0; t < n; t++) {
          const from = s * n + t;
          const to = p[s]! * n + p[t]!;
          if (adjacent[from] !== adjacent[to] || Math.abs(w[from]! - w[to]!) > 1e-9) return false;
        }
      }
      return true;
    });
  });
  return {
    n, w, adjacent, symmetryGroups,
    features: { tableEnd, leftHanded, hearing, mobility: [], kitchen: [] },
  };
}

function buildRound(n: number): Table {
  checkCount(n, 'nombre de sièges', 1);
  const radius = (n * SEAT_WIDTH_M) / (2 * Math.PI);
  const steps = (s: number, t: number) => Math.min(Math.abs(s - t), n - Math.abs(s - t));
  const candidates: number[][] = [];
  for (let r = 0; r < n; r++) {
    candidates.push(Array.from({ length: n }, (_, s) => (s + r) % n));
    candidates.push(Array.from({ length: n }, (_, s) => (r - s + n) % n));
  }
  const none = new Array<number>(n).fill(0);
  return finish(
    n,
    (s, t) => weightForDistance(2 * radius * Math.sin((Math.PI * steps(s, t)) / n)),
    (s, t) => steps(s, t) === 1,
    none,
    n === 1 ? [1] : [...none],
    [candidates],
  );
}

const MAX_SIDE = 30;

function buildLayout({ tables, closed }: Extract<TableSpec, { shape: 'layout' }>): Table {
  if (new Set(tables.map((t) => t.id)).size !== tables.length) throw new InputError('Deux tables ont le même identifiant.');
  for (const t of tables) {
    if (!Number.isFinite(t.x) || !Number.isFinite(t.y)) throw new InputError(`Position de ${t.name} invalide.`);
    if (t.shape === 'round') checkCount(t.seats, `nombre de places de ${t.name}`, 1, 2 * MAX_SIDE);
    else {
      checkCount(t.across, `nombre de places de ${t.name}`, 0, MAX_SIDE);
      checkCount(t.down, `nombre de places de ${t.name}`, 0, MAX_SIDE);
    }
  }
  const graph = seatGraph(tables, closed);
  checkCount(graph.slots.length, 'nombre de sièges', 1);
  return finish(
    graph.slots.length,
    (s, t) => weightForDistance(graph.distance(s, t)),
    graph.isAdjacent, graph.tableEnd, graph.leftHanded, graph.symmetries,
  );
}

type RectSeat = { side: 'top' | 'bottom' | 'left' | 'right'; /** rang depuis la gauche */ i: number };

function buildRect(spec: Extract<TableSpec, { shape: 'rect' }>): Table {
  const { top, bottom, left, right } = spec;
  checkCount(top, 'nombre de places en haut', 0);
  checkCount(bottom, 'nombre de places en bas', 0);
  checkCount(left, 'bout gauche', 0, 1);
  checkCount(right, 'bout droit', 0, 1);

  const seats: RectSeat[] = [];
  for (let i = 0; i < top; i++) seats.push({ side: 'top', i });
  if (right) seats.push({ side: 'right', i: 0 });
  for (let i = bottom - 1; i >= 0; i--) seats.push({ side: 'bottom', i });
  if (left) seats.push({ side: 'left', i: 0 });
  const n = seats.length;
  checkCount(n, 'nombre de sièges', 1);

  const length = (side: RectSeat['side']) => (side === 'top' ? top : side === 'bottom' ? bottom : 1);
  const isEnd = (s: RectSeat) => s.side === 'left' || s.side === 'right';
  /** Rang d'une place de côté compté depuis un bout de table (0 = place d'angle). */
  const rankFrom = (end: RectSeat, s: RectSeat) => (end.side === 'left' ? s.i : length(s.side) - 1 - s.i);

  const isAdjacent = (s: number, t: number): boolean => {
    const a = seats[s]!;
    const b = seats[t]!;
    if (isEnd(a) && isEnd(b)) return false;
    if (isEnd(a)) return rankFrom(a, b) === 0;
    if (isEnd(b)) return rankFrom(b, a) === 0;
    return a.side === b.side && Math.abs(a.i - b.i) === 1;
  };
  const weight = (s: number, t: number): number => {
    const a = seats[s]!;
    const b = seats[t]!;
    if (isEnd(a) && isEnd(b)) return Math.max(top, bottom) <= 1 ? 0.7 : 0;
    if (isEnd(a)) return rankFrom(a, b) === 1 ? 0.4 : 0;
    if (isEnd(b)) return rankFrom(b, a) === 1 ? 0.4 : 0;
    if (a.side === b.side) return 0;
    // Les deux côtés sont centrés l'un par rapport à l'autre.
    const offset = Math.abs(a.i - (length(a.side) - 1) / 2 - (b.i - (length(b.side) - 1) / 2));
    return offset <= 1 ? 0.7 - 0.3 * offset : 0;
  };

  const flipX = (s: RectSeat): RectSeat =>
    s.side === 'left' ? { side: 'right', i: 0 }
    : s.side === 'right' ? { side: 'left', i: 0 }
    : { side: s.side, i: length(s.side) - 1 - s.i };
  const flipY = (s: RectSeat): RectSeat =>
    s.side === 'top' ? { side: 'bottom', i: s.i }
    : s.side === 'bottom' ? { side: 'top', i: s.i }
    : s;
  const candidates = [(s: RectSeat) => s, flipX, flipY, (s: RectSeat) => flipX(flipY(s))]
    .map((f) => seats.map((s) => {
      const image = f(s);
      return seats.findIndex((t) => t.side === image.side && t.i === image.i);
    }))
    .filter((p) => new Set(p).size === n && !p.includes(-1));

  // Dans le sens horaire, le siège suivant est à la gauche du convive. Un voisin
  // d'angle ne gêne pas le coude : seul compte le voisin du même côté.
  const leftHanded = seats.map((s, k) => (seats[k + 1]?.side === s.side ? 0 : 1));
  return finish(n, weight, isAdjacent, seats.map((s) => (isEnd(s) ? 1 : 0)), leftHanded, [candidates]);
}
