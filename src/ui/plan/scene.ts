import { AUTO_TABLE } from '../../state/model.ts';
import { halfSize, placeSlots, SEAT_WIDTH, tableGroups, type Point } from '../../layout.ts';
import type { TableSpec } from '../../types.ts';

/** Identifiant de la table unique, ajustée au nombre d'invités. */
export { AUTO_TABLE };
/** Taille d'une carte, en unités du dessin. Un nom s'écrit en 14 unités. */
export const CARD = { w: 84, h: 36 };
/** Espace entre une carte et sa table, puis entre deux cartes. */
const GAP = 10;
const CARD_GAP = 6;
const MARK = 28;
/** Profondeur de la table unique, qui n'a pas de vraies dimensions. */
const DEPTH = 124;

export interface Card { w: number; h: number }
export interface SceneSeat extends Point {
  id: string;
  /** Numéro de la place pour le solveur. */
  index: number;
  table: string;
  /** Bord de la table devant le convive. */
  edge: Point;
  /** Direction de la table, vecteur unitaire. */
  inward: Point;
  /** Vrai si la carte a reculé : un trait la relie à sa place. */
  stem: boolean;
}
export interface SceneTable extends Point {
  id: string;
  name: string;
  /** Rayon, pour une table ronde. */
  r?: number;
  w: number;
  h: number;
}
export interface Box { x: number; y: number; width: number; height: number }
export interface Scene {
  seats: SceneSeat[];
  /** Places retirées à la main. */
  closed: { id: string; table: string; x: number; y: number }[];
  tables: SceneTable[];
  box: Box;
  /** Dessin tourné d'un quart de tour, dans le sens horaire. Le plan enregistré ne tourne pas. */
  turned: boolean;
  /** Unités du dessin par place le long d'une table. */
  pitch: number;
  /** Traits qui passent sur une carte ou une table. */
  crossings: number;
}
export interface SceneOptions { pitch: number; turned?: boolean; card?: Card; margin?: number }

/** Quart de tour horaire : le haut passe à droite, l'ordre des places reste horaire. */
const quarter = (p: Point): Point => ({ x: -p.y || 0, y: p.x });
/** Vecteur de l'écran vers le plan, en centimètres. */
export function toLayout(d: Point, scene: Pick<Scene, 'turned' | 'pitch'>): Point {
  const k = SEAT_WIDTH / scene.pitch;
  return scene.turned ? { x: d.y * k, y: -d.x * k || 0 } : { x: d.x * k, y: d.y * k };
}
/** Point du plan, en centimètres, vers le dessin. */
export function toDrawing(p: Point, scene: Pick<Scene, 'turned' | 'pitch'>): Point {
  const k = scene.pitch / SEAT_WIDTH;
  const q = { x: p.x * k, y: p.y * k };
  return scene.turned ? quarter(q) : q;
}

interface Slot { id: string; table: string; edge: Point; inward: Point; closed: boolean; /** Rang le long de son côté. */ along: number }

function source(spec: TableSpec, pitch: number): { tables: SceneTable[]; slots: Slot[] } {
  const slots: Slot[] = [];
  if (spec.shape === 'layout') {
    const k = pitch / SEAT_WIDTH;
    const tables = spec.tables.map((t): SceneTable => {
      const h = halfSize(t);
      return { id: t.id, name: t.name, x: t.x * k, y: t.y * k, w: 2 * h.x * k, h: 2 * h.y * k, ...(t.shape === 'round' && { r: h.x * k }) };
    });
    for (const s of placeSlots(spec.tables, spec.closed)) {
      if (s.status === 'blocked') continue;
      // « t2:B3 » : le rang sur le côté est dans l'identifiant.
      const along = Number(/\d+$/.exec(s.id)?.[0] ?? 0);
      slots.push({ id: s.id, table: s.table, edge: { x: s.edge.x * k, y: s.edge.y * k }, inward: s.inward, closed: s.status === 'closed', along });
    }
    return { tables, slots };
  }
  const add = (edge: Point, inward: Point, along: number) =>
    slots.push({ id: String(slots.length), table: AUTO_TABLE, edge, inward, closed: false, along });
  const auto = { id: AUTO_TABLE, name: '', x: 0, y: 0 };
  if (spec.shape === 'round') {
    const n = spec.seats;
    const r = Math.max(64, n > 1 ? pitch / (2 * Math.sin(Math.PI / n)) - GAP : 0);
    for (let i = 0; i < n; i++) {
      const angle = (2 * Math.PI * i) / n - Math.PI / 2;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      add({ x: r * cos, y: r * sin }, { x: -cos, y: -sin }, i);
    }
    return { tables: [{ ...auto, r, w: 2 * r, h: 2 * r }], slots };
  }
  const w = Math.max(spec.top, spec.bottom, 1) * pitch + 12;
  const h = DEPTH;
  const x = (count: number, i: number) => (i - (count - 1) / 2) * pitch;
  for (let i = 0; i < spec.top; i++) add({ x: x(spec.top, i), y: -h / 2 }, { x: 0, y: 1 }, i);
  if (spec.right) add({ x: w / 2, y: 0 }, { x: -1, y: 0 }, 0);
  for (let i = spec.bottom - 1; i >= 0; i--) add({ x: x(spec.bottom, i), y: h / 2 }, { x: 0, y: -1 }, i);
  if (spec.left) add({ x: -w / 2, y: 0 }, { x: 1, y: 0 }, 0);
  return { tables: [{ ...auto, w, h }], slots };
}

type Rect = Point & Card;
const apart = (a: Rect, b: Rect, gap: number) =>
  Math.abs(a.x - b.x) >= (a.w + b.w) / 2 + gap - 0.01 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2 + gap - 0.01;

/** Distance d'une carte à une table, négative si elles se chevauchent. */
function clearance(c: Rect, t: SceneTable): number {
  if (t.r !== undefined) {
    return Math.hypot(Math.max(0, Math.abs(c.x - t.x) - c.w / 2), Math.max(0, Math.abs(c.y - t.y) - c.h / 2)) - t.r;
  }
  const [dx, dy] = [Math.abs(c.x - t.x) - (c.w + t.w) / 2, Math.abs(c.y - t.y) - (c.h + t.h) / 2];
  return dx <= 0 && dy <= 0 ? Math.max(dx, dy) : Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
}

/** Le segment passe-t-il dans le rectangle ? */
function hits(a: Point, b: Point, r: Rect): boolean {
  let [from, to] = [0, 1];
  for (const [p, d, c, half] of [[a.x, b.x - a.x, r.x, r.w / 2], [a.y, b.y - a.y, r.y, r.h / 2]] as const) {
    if (Math.abs(d) < 1e-9) { if (Math.abs(p - c) >= half) return false; continue; }
    const [u, v] = [(c - half - p) / d, (c + half - p) / d];
    from = Math.max(from, Math.min(u, v));
    to = Math.min(to, Math.max(u, v));
  }
  return to - from > 1e-6;
}
/** Le trait repasse-t-il sur une table, une fois quitté le bord ? */
function overTable(a: Point, b: Point, t: SceneTable): boolean {
  for (let k = 0.15; k < 1; k += 0.1) {
    if (clearance({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, w: 0, h: 0 }, t) < -0.5) return true;
  }
  return false;
}
const side = (a: Point, b: Point, p: Point) => Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
const cross = (a: Point, b: Point, c: Point, d: Point) =>
  side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);

/**
 * Place une carte par siège. Chacune reste contre sa table si elle peut, sinon elle
 * recule jusqu'à ne plus rien toucher. Une carte n'en recouvre jamais une autre.
 */
export function buildScene(spec: TableSpec, { pitch, turned = false, card = CARD, margin = 6 }: SceneOptions): Scene {
  let { tables, slots } = source(spec, pitch);
  if (turned) {
    tables = tables.map((t) => ({ ...t, ...quarter(t), w: t.h, h: t.w }));
    slots = slots.map((s) => ({ ...s, edge: quarter(s.edge), inward: quarter(s.inward) }));
  }
  const open = slots.filter((s) => !s.closed);
  // Une carte sur deux (ou trois) d'abord, les suivantes derrière : les rangs sont réguliers.
  const tier = (s: Slot) => {
    const need = Math.abs(s.inward.y) > 0.5 ? card.w + CARD_GAP : card.h + CARD_GAP;
    return s.along % Math.max(1, Math.ceil(need / pitch - 0.01));
  };
  const order = open.map((_, i) => i).sort((a, b) => tier(open[a]!) - tier(open[b]!) || a - b);
  const placed: (Rect & { edge: Point; stem: boolean })[] = [];
  const seats: SceneSeat[] = [];
  let crossings = 0;

  for (const i of order) {
    const s = open[i]!;
    const out = { x: -s.inward.x, y: -s.inward.y };
    const reach = GAP + (Math.abs(out.x) * card.w + Math.abs(out.y) * card.h) / 2;
    // Le côté droit le plus proche des tables, puis de petits décalages pour contourner un obstacle.
    const shifts = [0, 12, -12, 24, -24, 40, -40, 60, -60];
    let best: (Rect & { edge: Point; stem: boolean }) | undefined;
    let bestCost = Infinity;
    let bestCrossings = 0;
    for (const shift of shifts) {
      if (Math.abs(shift) >= bestCost) continue;
      const at = (t: number): Rect => ({ ...card, x: s.edge.x + out.x * t - out.y * shift, y: s.edge.y + out.y * t + out.x * shift });
      const free = (c: Rect) => tables.every((t) => clearance(c, t) >= (t.id === s.table ? GAP - 0.01 : CARD_GAP))
        && placed.every((p) => apart(c, p, CARD_GAP));
      let t = reach;
      while (!free(at(t))) t += 2;
      const c = at(t);
      const own = tables.find((x) => x.id === s.table)!;
      const stem = shift !== 0 || clearance(c, own) > GAP + 4;
      const count = (stem ? placed.filter((p) => hits(s.edge, c, { ...p, w: p.w + 2, h: p.h + 2 })).length
        + tables.filter((x) => overTable(s.edge, c, x)).length : 0)
        + placed.filter((p) => p.stem && (hits(p.edge, p, { ...c, w: c.w + 2, h: c.h + 2 }) || (stem && cross(p.edge, p, s.edge, c)))).length;
      const cost = t - reach + Math.abs(shift) + 160 * count;
      if (cost < bestCost) { best = { ...c, edge: s.edge, stem }; bestCost = cost; bestCrossings = count; }
    }
    placed.push(best!);
    crossings += bestCrossings;
    seats[i] = { id: s.id, index: i, table: s.table, x: best!.x, y: best!.y, edge: s.edge, inward: s.inward, stem: best!.stem };
  }

  const closed = slots.filter((s) => s.closed).map((s) => {
    const mark = { w: MARK, h: MARK };
    let t = GAP + MARK / 2;
    const at = (d: number): Rect => ({ ...mark, x: s.edge.x - s.inward.x * d, y: s.edge.y - s.inward.y * d });
    while (placed.some((p) => !apart(at(t), p, 2)) || tables.some((x) => x.id !== s.table && clearance(at(t), x) < 0)) t += 2;
    placed.push({ ...at(t), edge: s.edge, stem: false });
    return { id: s.id, table: s.table, x: at(t).x, y: at(t).y };
  });

  const boxes = [...tables, ...placed];
  const left = Math.min(...boxes.map((b) => b.x - b.w / 2)) - margin;
  const top = Math.min(...boxes.map((b) => b.y - b.h / 2)) - margin;
  const box = {
    x: left, y: top,
    width: Math.max(...boxes.map((b) => b.x + b.w / 2)) + margin - left,
    height: Math.max(...boxes.map((b) => b.y + b.h / 2)) + margin - top,
  };
  return { seats, closed, tables, box, turned, pitch, crossings };
}

export interface Fit { scene: Scene; /** Pixels par unité du dessin. */ scale: number }
/** Taille d'un nom en unités, et bornes à l'écran en pixels. */
const NAME = 13;
const SMALLEST = 12;
const LARGEST = 1.25;
/** Au-delà, grossir n'aide plus : mieux vaut des noms contre la table. */
const COMFORT = 1.1;

const pitches = (spec: TableSpec, turned: boolean): number[] => {
  if (spec.shape === 'layout') return [92, 70, 56, 45];
  if (spec.shape === 'round') return [92, 76, 64, 56, 50, 45, 41, 37, 34, 31];
  return turned ? [44, 30, 22] : [92, 60, 45, 31];
};

/**
 * Choisit la disposition qui donne les noms les plus grands dans la place disponible.
 * Sur grand écran, seule la table unique peut tourner, et seulement si les noms seraient
 * sinon trop petits : un assemblage qui pivote pendant qu'on le compose désoriente.
 * `previous` évite de changer de disposition pour un gain minime.
 */
export function fitScene(spec: TableSpec, room: { width: number; height: number }, compact: boolean, previous?: Pick<Scene, 'turned' | 'pitch'>): Fit {
  const rate = (scene: Scene) => {
    const [w, h] = [room.width / scene.box.width, room.height / scene.box.height];
    const least = SMALLEST / NAME;
    const whole = Math.min(w, h, LARGEST);
    const stems = scene.seats.filter((s) => s.stem).length / Math.max(1, scene.seats.length);
    const same = previous?.turned === scene.turned && previous.pitch === scene.pitch ? 0.08 : 0;
    // Un trait très long (fond d'un angle) se suit mal : mieux vaut des noms un peu plus petits.
    const longest = Math.max(0, ...scene.seats.filter((s) => s.stem).map((s) => Math.hypot(s.x - s.edge.x, s.y - s.edge.y)));
    const penalty = 0.35 * stems + 0.004 * Math.max(0, longest - 110) + 2 * scene.crossings - same;
    if (whole >= least) return { scale: whole, score: Math.min(whole, COMFORT) - penalty };
    // Trop grand pour l'écran : défiler vers le bas plutôt que de côté.
    const scale = Math.max(least, Math.min(w, 1.1));
    const over = 3 * Math.max(0, scene.box.width * scale - room.width) + Math.max(0, scene.box.height * scale - room.height);
    return { scale, score: -1 - over / 1000 - penalty };
  };
  const pick = (turned: boolean) => pitches(spec, turned).map((pitch) => {
    const scene = buildScene(spec, { pitch, turned });
    return { scene, ...rate(scene) };
  }).reduce((a, b) => (b.score > a.score + 1e-9 ? b : a));

  const straight = pick(false);
  if (spec.shape === 'round' || (!compact && (straight.score > 0 || spec.shape === 'layout'))) return straight;
  const turned = pick(true);
  return turned.score > straight.score + (previous?.turned ? 0 : 0.08) ? turned : straight;
}

/** Courbe entre deux voisins, dessinée sur la nappe, avec son milieu. */
export function linkPath(a: SceneSeat, b: SceneSeat): { d: string; middle: Point; at: (t: number) => Point } {
  const start = (s: SceneSeat): Point => ({ x: s.edge.x + s.inward.x * 11, y: s.edge.y + s.inward.y * 11 });
  const [p, q] = [start(a), start(b)];
  const bend = Math.min(14, Math.hypot(p.x - q.x, p.y - q.y) * 0.22);
  const c = {
    x: (p.x + q.x) / 2 + (a.inward.x + b.inward.x) * bend,
    y: (p.y + q.y) / 2 + (a.inward.y + b.inward.y) * bend,
  };
  const f = (v: Point) => `${v.x.toFixed(1)} ${v.y.toFixed(1)}`;
  const at = (t: number): Point => ({
    x: (1 - t) ** 2 * p.x + 2 * t * (1 - t) * c.x + t ** 2 * q.x,
    y: (1 - t) ** 2 * p.y + 2 * t * (1 - t) * c.y + t ** 2 * q.y,
  });
  return { d: `M ${f(p)} Q ${f(c)} ${f(q)}`, middle: at(0.5), at };
}

/** Rectangle repéré par son centre. */
export interface Area extends Point { w: number; h: number }
export const NOTE = { w: 30, h: 17 } as const;
const overlap = (a: Area, b: Area) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 1 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + 1;

/**
 * Où écrire la note de chaque lien, sans couvrir une autre note ni un nom de table.
 * Faute de place, une note est omise, sauf si son lien est `needed`.
 */
export function placeNotes(links: readonly { a: SceneSeat; b: SceneSeat; needed: boolean }[], taken: readonly Area[]): (Point | undefined)[] {
  const areas = [...taken];
  const result = new Array<Point | undefined>(links.length).fill(undefined);
  const order = links.map((_, i) => i).sort((x, y) => Number(links[y]!.needed) - Number(links[x]!.needed));
  for (const i of order) {
    const { a, b, needed } = links[i]!;
    const { at, middle } = linkPath(a, b);
    const spot = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9].map(at).find((p) => !areas.some((o) => overlap({ ...p, ...NOTE }, o)))
      ?? (needed ? middle : undefined);
    if (!spot) continue;
    result[i] = spot;
    areas.push({ ...spot, ...NOTE });
  }
  return result;
}

/** Où écrire le nom d'une table : au centre, ou à côté si un repère d'entente s'y trouve. */
export function namePosition(t: SceneTable, marks: readonly Point[]): Point {
  const along = t.w > t.h ? { x: 1, y: 0 } : { x: 0, y: 1 };
  const reach = Math.max(t.w, t.h) / 2 - 30;
  for (const k of [0, 24, -24, 40, -40, 60, -60, 85, -85]) {
    if (Math.abs(k) > Math.max(0, reach)) continue;
    const p = { x: t.x + along.x * k, y: t.y + along.y * k };
    if (marks.every((m) => Math.abs(m.x - p.x) > 48 || Math.abs(m.y - p.y) > 32)) return p;
  }
  return t;
}

/** Bout du trait qui relie une place à sa carte : il s'arrête au bord, pas sous le nom. */
export function stemEnd(s: Pick<SceneSeat, 'x' | 'y' | 'edge'>, card: Card): Point {
  const d = { x: s.x - s.edge.x, y: s.y - s.edge.y };
  const cut = Math.min(card.w / 2 / Math.abs(d.x || 1e-9), card.h / 2 / Math.abs(d.y || 1e-9), 1);
  return { x: s.x - d.x * cut, y: s.y - d.y * cut };
}

/** Place voisine à l'écran dans la direction d'une flèche, pour la navigation au clavier. */
export function seatTowards(seats: readonly SceneSeat[], from: number, direction: Point): number | undefined {
  const here = seats[from];
  if (!here) return undefined;
  let best: number | undefined;
  let bestCost = Infinity;
  for (const s of seats) {
    const d = { x: s.x - here.x, y: s.y - here.y };
    const ahead = d.x * direction.x + d.y * direction.y;
    const aside = Math.abs(d.x * direction.y - d.y * direction.x);
    if (s.index === from || ahead <= 2) continue;
    // Hors du cône de la flèche, une place ne sert que de dernier recours.
    const cost = ahead + 2 * aside + (aside > ahead * 2.5 ? 1e4 : 0);
    if (cost < bestCost) { best = s.index; bestCost = cost; }
  }
  return best;
}

/** Tables collées à au moins une autre. */
export function gluedTables(spec: TableSpec): Set<string> {
  if (spec.shape !== 'layout') return new Set();
  const groups = tableGroups(spec.tables);
  return new Set(spec.tables.filter((_, i) => groups.some((g, j) => j !== i && g === groups[i])).map((t) => t.id));
}
