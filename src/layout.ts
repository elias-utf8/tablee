import type { LayoutTable } from './types.ts';

/** Toutes les longueurs sont en centimètres. L'axe y va vers le bas. */
export interface Point { x: number; y: number }

export const SEAT_WIDTH = 60;
const MIN_SIDE = 90;
/** Le centre d'une chaise est à cette distance du bord de la table. */
const CHAIR_OFFSET = 30;
const CHAIR_RADIUS = 25;
/** Écart minimal entre les centres de deux chaises de tables différentes. */
const CHAIR_GAP = 50;
const TOUCH = 1.5;

/** `blocked` : gênée par une autre table. `closed` : retirée à la main. */
export type SlotStatus = 'open' | 'blocked' | 'closed';

export interface Slot {
  /** Identifiant stable, par exemple « t2:T0 ». */
  id: string;
  table: string;
  /** Rang dans le sens horaire autour de sa table, places fermées comprises. */
  rank: number;
  /** Bord de la table devant le convive. */
  edge: Point;
  /** Direction du regard, vecteur unitaire. */
  inward: Point;
  chair: Point;
  /** Longueur du côté, ou 0 pour une table ronde. */
  sideLength: number;
  status: SlotStatus;
}

const hypot = Math.hypot;
export const radiusOf = (seats: number) =>
  Math.round(Math.max(MIN_SIDE / 2, (seats * SEAT_WIDTH) / (2 * Math.PI)) * 10) / 10;

/** Demi-largeur et demi-hauteur. */
export function halfSize(t: LayoutTable): Point {
  if (t.shape === 'round') return { x: radiusOf(t.seats), y: radiusOf(t.seats) };
  return { x: Math.max(MIN_SIDE, t.across * SEAT_WIDTH) / 2, y: Math.max(MIN_SIDE, t.down * SEAT_WIDTH) / 2 };
}

/** Distance signée d'un point au bord de la table, négative à l'intérieur. */
function signedDistance(p: Point, t: LayoutTable): number {
  const half = halfSize(t);
  if (t.shape === 'round') return hypot(p.x - t.x, p.y - t.y) - half.x;
  const dx = Math.abs(p.x - t.x) - half.x;
  const dy = Math.abs(p.y - t.y) - half.y;
  return dx <= 0 && dy <= 0 ? Math.max(dx, dy) : hypot(Math.max(dx, 0), Math.max(dy, 0));
}

/** Espace entre deux tables, négatif si elles se chevauchent. */
function gap(a: LayoutTable, b: LayoutTable): number {
  if (a.shape === 'round') return signedDistance(a, b) - halfSize(a).x;
  if (b.shape === 'round') return signedDistance(b, a) - halfSize(b).x;
  const [ha, hb] = [halfSize(a), halfSize(b)];
  const dx = Math.abs(a.x - b.x) - ha.x - hb.x;
  const dy = Math.abs(a.y - b.y) - ha.y - hb.y;
  return dx <= 0 && dy <= 0 ? Math.max(dx, dy) : hypot(Math.max(dx, 0), Math.max(dy, 0));
}

export const overlaps = (a: LayoutTable, b: LayoutTable): boolean => gap(a, b) < -TOUCH;

/** Vrai si les deux tables sont collées. Deux coins qui se touchent ne suffisent pas. */
export function touches(a: LayoutTable, b: LayoutTable): boolean {
  if (Math.abs(gap(a, b)) > TOUCH) return false;
  if (a.shape === 'round' || b.shape === 'round') return true;
  const [ha, hb] = [halfSize(a), halfSize(b)];
  return Math.min(Math.abs(a.x - b.x) - ha.x - hb.x, Math.abs(a.y - b.y) - ha.y - hb.y) < -10;
}

/** Groupes de tables collées entre elles : numéro de groupe de chaque table. */
export function tableGroups(tables: LayoutTable[]): number[] {
  const group = tables.map((_, i) => i);
  tables.forEach((a, i) => tables.slice(0, i).forEach((b, j) => {
    if (!touches(a, b)) return;
    const [from, to] = [group[i]!, group[j]!];
    group.forEach((g, k) => { if (g === from) group[k] = to; });
  }));
  return group;
}

function slotsOf(t: LayoutTable): Slot[] {
  const half = halfSize(t);
  const slots: Slot[] = [];
  const add = (name: string, edge: Point, inward: Point, sideLength: number) => slots.push({
    id: `${t.id}:${name}`, table: t.id, rank: slots.length, edge, inward, sideLength, status: 'open',
    chair: { x: edge.x - inward.x * CHAIR_OFFSET, y: edge.y - inward.y * CHAIR_OFFSET },
  });
  if (t.shape === 'round') {
    for (let i = 0; i < t.seats; i++) {
      const angle = (2 * Math.PI * (i + (t.turned ? 0.5 : 0))) / t.seats - Math.PI / 2;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      add(`O${i}`, { x: t.x + half.x * cos, y: t.y + half.x * sin }, { x: -cos, y: -sin }, 0);
    }
    return slots;
  }
  const along = (i: number, count: number) => (i - (count - 1) / 2) * SEAT_WIDTH;
  const { across, down } = t;
  for (let i = 0; i < across; i++) add(`T${i}`, { x: t.x + along(i, across), y: t.y - half.y }, { x: 0, y: 1 }, 2 * half.x);
  for (let i = 0; i < down; i++) add(`R${i}`, { x: t.x + half.x, y: t.y + along(i, down) }, { x: -1, y: 0 }, 2 * half.y);
  for (let i = across - 1; i >= 0; i--) add(`B${i}`, { x: t.x + along(i, across), y: t.y + half.y }, { x: 0, y: -1 }, 2 * half.x);
  for (let i = down - 1; i >= 0; i--) add(`L${i}`, { x: t.x - half.x, y: t.y + along(i, down) }, { x: 1, y: 0 }, 2 * half.y);
  return slots;
}

/** Toutes les places, avec celles que les autres tables rendent inutilisables. */
export function placeSlots(tables: LayoutTable[], closed: string[] = []): Slot[] {
  const slots = tables.flatMap(slotsOf);
  const kept: Slot[] = [];
  for (const s of slots) {
    if (closed.includes(s.id)) { s.status = 'closed'; continue; }
    const hitsTable = tables.some((t) => t.id !== s.table && signedDistance(s.chair, t) < CHAIR_RADIUS - 0.01);
    // Dans un angle rentrant, deux chaises se gênent : la première table garde la sienne.
    const hitsChair = kept.some((k) => k.table !== s.table
      && hypot(k.chair.x - s.chair.x, k.chair.y - s.chair.y) < CHAIR_GAP - 0.01);
    if (hitsTable || hitsChair) s.status = 'blocked';
    else kept.push(s);
  }
  return slots;
}

export const openSlots = (tables: LayoutTable[], closed?: string[]): Slot[] =>
  placeSlots(tables, closed).filter((s) => s.status === 'open');

/** Profondeur de plateau devant une place, à travers les tables collées. */
function depthAhead(s: Slot, group: LayoutTable[]): number {
  let depth = 0;
  for (let moved = true; moved;) {
    moved = false;
    const p = { x: s.edge.x + s.inward.x * (depth + 2 * TOUCH), y: s.edge.y + s.inward.y * (depth + 2 * TOUCH) };
    for (const t of group) {
      if (signedDistance(p, t) >= 0) continue;
      const half = halfSize(t);
      const horizontal = s.inward.x !== 0;
      const [center, across, reach] = horizontal
        ? [(t.x - s.edge.x) * s.inward.x, p.y - t.y, half.x] : [(t.y - s.edge.y) * s.inward.y, p.x - t.x, half.y];
      const exit = center + (t.shape === 'round' ? Math.sqrt(Math.max(0, reach ** 2 - across ** 2)) : reach);
      if (exit > depth + TOUCH) { depth = exit; moved = true; }
      break;
    }
  }
  return depth;
}

export interface SeatGraph {
  slots: Slot[];
  /** Distance de conversation en mètres, ou `Infinity` si l'on ne se parle pas. */
  distance: (s: number, t: number) => number;
  isAdjacent: (s: number, t: number) => boolean;
  tableEnd: number[];
  leftHanded: number[];
  /** Permutations candidates, par groupe de tables collées. */
  symmetries: number[][][];
}

export function seatGraph(tables: LayoutTable[], closed?: string[]): SeatGraph {
  const slots = openSlots(tables, closed);
  const groups = tableGroups(tables);
  const tableIndex = new Map(tables.map((t, i) => [t.id, i]));
  const tableOf = (s: Slot) => tables[tableIndex.get(s.table)!]!;
  const groupOf = (s: Slot) => groups[tableIndex.get(s.table)!]!;
  const totals = new Map(tables.map((t) => [t.id, t.shape === 'round' ? t.seats : 2 * (t.across + t.down)]));

  const isAdjacent = (i: number, j: number): boolean => {
    const [a, b] = [slots[i]!, slots[j]!];
    if (i === j || groupOf(a) !== groupOf(b)) return false;
    const apart = hypot(a.chair.x - b.chair.x, a.chair.y - b.chair.y);
    if (a.table !== b.table) return apart <= 100;
    const total = totals.get(a.table)!;
    const step = Math.abs(a.rank - b.rank);
    return Math.min(step, total - step) === 1 && (tableOf(a).shape === 'round' || apart <= 130);
  };
  const distance = (i: number, j: number): number => {
    const [a, b] = [slots[i]!, slots[j]!];
    if (groupOf(a) !== groupOf(b)) return Infinity;
    const d = { x: b.edge.x - a.edge.x, y: b.edge.y - a.edge.y };
    const ahead = d.x * a.inward.x + d.y * a.inward.y;
    const aheadB = -(d.x * b.inward.x + d.y * b.inward.y);
    const sameSide = a.inward.x * b.inward.x + a.inward.y * b.inward.y > 0.95 && Math.abs(ahead) < 20;
    // Même rang avec quelqu'un entre les deux, ou dos à dos.
    if (sameSide || (ahead < -1 && aheadB < -1)) return Infinity;
    return hypot(d.x, d.y) / 100;
  };

  const tableEnd = slots.map((s) => {
    if (s.sideLength === 0) return 0;
    const group = tables.filter((_, i) => groups[i] === groupOf(s));
    return depthAhead(s, group) > 1.3 * s.sideLength ? 1 : 0;
  });
  const leftHanded = slots.map((s, i) => {
    const left = { x: s.inward.y, y: -s.inward.x };
    const elbow = slots.some((t, j) => {
      if (!isAdjacent(i, j)) return false;
      const facing = s.inward.x * t.inward.x + s.inward.y * t.inward.y;
      const side = (t.edge.x - s.edge.x) * left.x + (t.edge.y - s.edge.y) * left.y;
      return side > 1 && (facing > 0.5 || (s.table === t.table && s.sideLength === 0));
    });
    return elbow ? 0 : 1;
  });

  const symmetries = [...new Set(groups)].map((g) => {
    const group = tables.filter((_, i) => groups[i] === g);
    const xs = group.flatMap((t) => [t.x - halfSize(t).x, t.x + halfSize(t).x]);
    const ys = group.flatMap((t) => [t.y - halfSize(t).y, t.y + halfSize(t).y]);
    const center = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    const only = group.length === 1 ? group[0]! : undefined;
    const steps = only?.shape === 'round' ? only.seats : 4;
    // Une table ronde tournée d'un demi-siège a un autre axe de symétrie.
    const axis = only?.shape === 'round' && only.turned ? (2 * Math.PI) / only.seats : 0;
    const perms: number[][] = [];
    for (let k = 0; k < steps; k++) {
      for (const flip of [1, -1]) {
        const angle = (2 * Math.PI * k) / steps + (flip < 0 ? axis : 0);
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
        const image = (p: Point): Point => {
          const [x, y] = [(p.x - center.x) * flip, p.y - center.y];
          return { x: center.x + x * cos - y * sin, y: center.y + x * sin + y * cos };
        };
        const perm = slots.map((s, i) => {
          if (groupOf(s) !== g) return i;
          const p = image(s.edge);
          return slots.findIndex((t) => groupOf(t) === g && hypot(t.edge.x - p.x, t.edge.y - p.y) < TOUCH);
        });
        if (!perm.includes(-1) && new Set(perm).size === perm.length) perms.push(perm);
      }
    }
    return perms;
  });
  return { slots, distance, isAdjacent, tableEnd, leftHanded, symmetries };
}

// ------------------------------------------------------------------ Déplacement

/**
 * Position la plus proche de `target` où la table ne chevauche aucune autre, avec
 * un aimantage qui la colle aux tables voisines et aligne les bords et les centres.
 */
export function snapTable(tables: LayoutTable[], id: string, target: Point, reach = 35): Point {
  const moving = tables.find((t) => t.id === id)!;
  const others = tables.filter((t) => t.id !== id);
  const half = halfSize(moving);
  const at = (p: Point): LayoutTable => ({ ...moving, ...p });
  const free = (p: Point) => !others.some((o) => overlaps(at(p), o));
  type Value = readonly [value: number, bonus: number];

  const xs: Value[] = [[target.x, 0]];
  const ys: Value[] = [[target.y, 0]];
  const candidates: (Point & { bonus: number })[] = [];
  for (const o of others) {
    const h = halfSize(o);
    for (const [list, center, own, other, wanted] of [
      [xs, o.x, half.x, h.x, target.x], [ys, o.y, half.y, h.y, target.y],
    ] as const) {
      for (const sign of [-1, 1]) {
        list.push([center + sign * (other + own), 8], [center + sign * (other - own), 8]);
      }
      const step = SEAT_WIDTH / 2;
      list.push([center, 8], [center + step * Math.round((wanted - center) / step), 3]);
    }
    if (moving.shape === 'round' && o.shape === 'round') {
      const d = hypot(target.x - o.x, target.y - o.y) || 1;
      const k = (half.x + h.x) / d;
      candidates.push({ x: o.x + (target.x - o.x || 1) * k, y: o.y + (target.y - o.y) * k, bonus: 0 });
    } else if (moving.shape === 'round' || o.shape === 'round') {
      // Contact entre un cercle et le point le plus proche du rectangle.
      const circle = moving.shape === 'round' ? { ...target, r: half.x } : { x: o.x, y: o.y, r: h.x };
      const box = moving.shape === 'round' ? { x: o.x, y: o.y, h } : { ...target, h: half };
      const q = {
        x: Math.max(box.x - box.h.x, Math.min(box.x + box.h.x, circle.x)),
        y: Math.max(box.y - box.h.y, Math.min(box.y + box.h.y, circle.y)),
      };
      const d = hypot(circle.x - q.x, circle.y - q.y);
      if (d > 0) {
        const push = ((circle.r - d) / d) * (moving.shape === 'round' ? 1 : -1);
        candidates.push({ x: target.x + (circle.x - q.x) * push, y: target.y + (circle.y - q.y) * push, bonus: 0 });
      }
    }
  }
  for (const [x, bx] of xs) for (const [y, by] of ys) candidates.push({ x, y, bonus: bx + by });

  const limit = free(target) ? reach + 0.1 : Infinity;
  let best: Point | undefined;
  let bestCost = Infinity;
  for (const { x, y, bonus } of candidates) {
    // `+ 0` : jamais de zéro négatif, qu'un enregistrement ne conserve pas.
    const p = { x: Math.round(x * 10) / 10 + 0, y: Math.round(y * 10) / 10 + 0 };
    const far = hypot(p.x - target.x, p.y - target.y);
    if (far > limit || far - bonus - 30 >= bestCost || !free(p)) continue;
    const cost = far - bonus - (others.some((o) => touches(at(p), o)) ? 30 : 0);
    if (cost < bestCost) { best = p; bestCost = cost; }
  }
  return best ?? { x: moving.x, y: moving.y };
}

/** Écarte les tables qui se chevauchent, en gardant la première en place. */
function settle(tables: LayoutTable[]): LayoutTable[] {
  const done: LayoutTable[] = [];
  for (const t of tables) {
    const overlapping = done.some((o) => overlaps(t, o));
    done.push(overlapping ? { ...t, ...snapTable([...done, t], t.id, t) } : t);
  }
  return done;
}

/**
 * Remplace une table par une version de taille ou de forme différente. Les tables
 * collées, et celles qui en dépendent, suivent le bord qui s'est déplacé.
 */
export function replaceTable(tables: LayoutTable[], next: LayoutTable): LayoutTable[] {
  const index = tables.findIndex((t) => t.id === next.id);
  const old = tables[index]!;
  const [before, after] = [halfSize(old), halfSize(next)];
  const shift = new Map<number, Point>([[index, { x: 0, y: 0 }]]);
  tables.forEach((t, i) => {
    if (i === index || !touches(old, t) || shift.has(i)) return;
    const [dx, dy] = [t.x - old.x, t.y - old.y];
    const h = halfSize(t);
    let move: Point;
    if (Math.abs(dx) - h.x - before.x >= Math.abs(dy) - h.y - before.y) {
      move = { x: Math.sign(dx) * (after.x - before.x), y: 0 };
    } else {
      move = { x: 0, y: Math.sign(dy) * (after.y - before.y) };
    }
    // Entraîner tout ce qui est accroché à cette table.
    const queue = [i];
    shift.set(i, move);
    while (queue.length > 0) {
      const from = queue.pop()!;
      tables.forEach((u, j) => {
        if (shift.has(j) || touches(old, u) || !touches(tables[from]!, u)) return;
        shift.set(j, move);
        queue.push(j);
      });
    }
  });
  const moved = tables.map((t, i): LayoutTable => {
    if (i === index) return next;
    const d = shift.get(i);
    return d ? { ...t, x: t.x + d.x, y: t.y + d.y } : t;
  });
  // La table modifiée reste en place, les autres s'écartent si besoin.
  const settled = settle([moved[index]!, ...moved.filter((_, i) => i !== index)]);
  const byId = new Map(settled.map((t) => [t.id, t]));
  // Un contact perdu (forme arrondie, par exemple) est rétabli.
  for (const t of tables) {
    if (t.id === next.id || !touches(old, t)) continue;
    const current = byId.get(t.id)!;
    if (touches(current, byId.get(next.id)!)) continue;
    const pulled = { ...current, ...snapTable([byId.get(next.id)!, current], t.id, current, 200) };
    if (![...byId.values()].some((o) => o.id !== t.id && overlaps(pulled, o))) byId.set(t.id, pulled);
  }
  return tables.map((t) => byId.get(t.id)!);
}
