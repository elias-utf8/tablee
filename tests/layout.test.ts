import { describe, expect, it } from 'vitest';
import {
  halfSize, openSlots, overlaps, placeSlots, replaceTable, snapTable, tableGroups, touches,
} from '../src/layout.ts';
import {
  buildModel, canonicalKey, createRandom, evaluate, findFeasible, isFeasible, searchAnnealing, searchExhaustive, solve,
} from '../src/solver.ts';
import { buildTable } from '../src/table.ts';
import type { Constraint, LayoutTable, Problem } from '../src/types.ts';
import { plainGuests, randomProblem } from './helpers.ts';

const rect = (id: string, across: number, down: number, x = 0, y = 0): LayoutTable =>
  ({ id, name: id, shape: 'rect', across, down, x, y });
const circle = (id: string, seats: number, x = 0, y = 0): LayoutTable => ({ id, name: id, shape: 'round', seats, x, y });

/** Sièges, poids et voisinage désignés par leur identifiant. */
function graph(tables: LayoutTable[], closed: string[] = []) {
  const ids = openSlots(tables, closed).map((s) => s.id);
  const table = buildTable({ shape: 'layout', tables, closed });
  const at = (a: string, b: string) => {
    expect(ids).toContain(a);
    expect(ids).toContain(b);
    return ids.indexOf(a) * table.n + ids.indexOf(b);
  };
  return {
    ids, table,
    w: (a: string, b: string) => table.w[at(a, b)]!,
    adjacent: (a: string, b: string) => table.adjacent[at(a, b)] === 1,
    ends: ids.filter((_, i) => table.features.tableEnd[i]),
  };
}
const status = (tables: LayoutTable[], wanted: string) => placeSlots(tables).filter((s) => s.status === wanted).map((s) => s.id);

describe('tables collées', () => {
  // Deux rectangles bout à bout : 300 × 90 puis 120 × 90.
  const line = [rect('a', 5, 1), rect('b', 2, 1, 210)];

  it('retire les places de la jonction, et seulement elles', () => {
    expect(status(line, 'blocked')).toEqual(['a:R0', 'b:L0']);
    expect(status([rect('a', 5, 1), rect('b', 2, 1, 400)], 'blocked')).toEqual([]);
  });

  it('relie les convives d’une table à l’autre', () => {
    const g = graph(line);
    expect(g.adjacent('a:T4', 'b:T0')).toBe(true);
    expect(g.w('a:T4', 'b:T0')).toBe(1);
    expect(g.w('a:T4', 'b:B0')).toBeCloseTo(0.4, 1);
    // Quelqu'un est assis entre les deux.
    expect(g.w('a:T4', 'b:T1')).toBe(0);
    expect(g.w('a:T0', 'b:T0')).toBe(0);
  });

  it('ne garde comme bouts de table que les deux extrémités', () => {
    expect(graph(line).ends).toEqual(['a:L0', 'b:R0']);
    expect(graph([rect('a', 2, 2)]).ends).toEqual([]);
    expect(graph([rect('a', 5, 1), rect('b', 1, 1, 195)]).ends).toEqual(['a:L0', 'b:R0']);
  });

  it('gère une table en T', () => {
    const tables = [rect('a', 6, 1), rect('b', 1, 3, 0, 45 + 90)];
    expect(status(tables, 'blocked')).toEqual(['a:B3', 'a:B2', 'b:T0', 'b:L0', 'b:R0'].sort((x, y) =>
      placeSlots(tables).findIndex((s) => s.id === x) - placeSlots(tables).findIndex((s) => s.id === y)));
    const g = graph(tables);
    // Les deux convives de l'angle sont voisins.
    expect(g.adjacent('a:B4', 'b:R1')).toBe(true);
    expect(g.w('a:B0', 'b:R1')).toBe(0);
    expect(g.ends).toContain('b:B0');
  });

  it('ne fait pas parler deux personnes dos à dos dans un U', () => {
    const tables = [rect('a', 6, 1), rect('b', 1, 4, -135, 45 + 120), rect('c', 1, 4, 135, 45 + 120)];
    const g = graph(tables);
    expect(tableGroups(tables)).toEqual([0, 0, 0]);
    expect(g.w('b:R2', 'c:L2')).toBe(0);
    expect(g.w('b:R2', 'b:L2')).toBeCloseTo(0.7);
  });

  it('colle une table ronde à un rectangle', () => {
    const r = halfSize(circle('b', 6)).x;
    const tables = [rect('a', 4, 1), circle('b', 6, 120 + r)];
    expect(touches(tables[0]!, tables[1]!)).toBe(true);
    expect(status(tables, 'blocked')).toContain('a:R0');
  });

  it('sépare les tables qui ne se touchent pas', () => {
    const g = graph([rect('a', 2, 0), rect('b', 2, 0, 130)]);
    expect(g.w('a:T1', 'b:T0')).toBe(0);
    expect(g.adjacent('a:T1', 'b:T0')).toBe(false);
  });

  it('retire une place fermée à la main', () => {
    expect(graph(line, ['a:T0']).ids).not.toContain('a:T0');
    expect(graph(line, ['a:T0']).ids).toHaveLength(15);
  });
});

describe('déplacement', () => {
  it('aimante et aligne une table lâchée tout près', () => {
    const tables = [rect('a', 5, 1), rect('b', 2, 1, 500)];
    expect(snapTable(tables, 'b', { x: 222, y: 9 })).toEqual({ x: 210, y: 0 });
    expect(snapTable(tables, 'b', { x: 198, y: -6 })).toEqual({ x: 210, y: 0 });
    expect(snapTable(tables, 'b', { x: 400, y: 0 })).toEqual({ x: 400, y: 0 });
  });

  it('ne laisse jamais deux tables se chevaucher', () => {
    const random = createRandom(4);
    let tables = [rect('a', 5, 1), rect('b', 2, 2, 400), circle('c', 7, 0, 400), rect('d', 1, 3, -400)];
    const clean = () => tables.every((t, i) => tables.slice(i + 1).every((u) => !overlaps(t, u)));
    for (let step = 0; step < 150; step++) {
      const t = tables[Math.floor(random() * tables.length)]!;
      if (step % 5 === 4) {
        const next = t.shape === 'round' ? { ...t, seats: 3 + Math.floor(random() * 9) }
          : { ...t, across: 1 + Math.floor(random() * 5), down: Math.floor(random() * 4) };
        tables = replaceTable(tables, next);
      } else {
        const target = { x: random() * 700 - 350, y: random() * 700 - 350 };
        tables = tables.map((u) => (u === t ? { ...u, ...snapTable(tables, t.id, target) } : u));
      }
      expect(clean()).toBe(true);
    }
  });

  it('garde les tables collées quand on en agrandit une', () => {
    const tables = [rect('a', 5, 1), rect('b', 2, 1, 210), rect('c', 1, 1, 315), circle('d', 5, 0, 45 + halfSize(circle('d', 5)).x)];
    const bigger = replaceTable(tables, rect('a', 7, 1));
    expect(bigger.map((t) => t.x)).toEqual([0, 270, 375, 0]);
    expect(tableGroups(bigger)).toEqual([0, 0, 0, 0]);
    expect(tableGroups(replaceTable(tables, { ...circle('a', 8) }))).toEqual([0, 0, 0, 0]);
  });
});

describe('placement sur plusieurs tables', () => {
  const zone = (guest: string, tables: LayoutTable[], id: string): Constraint => ({
    kind: 'zone', guest, label: `à ${id}`,
    seats: openSlots(tables).flatMap((s, i) => (s.table === id ? [i] : [])),
  });
  const line = [rect('a', 2, 0), rect('b', 2, 0, 120)];

  it('rapproche de la jonction deux amis imposés sur des tables différentes', () => {
    for (const n of [8, 20]) {
      const side = n / 4;
      const tables = [rect('a', side, 0), rect('b', side, 0, side * 60)];
      const result = solve({
        guests: plainGuests(n), table: { shape: 'layout', tables },
        relations: [{ a: 'g0', b: 'g1', closeness: 1, quality: 1 }],
        constraints: [zone('g0', tables, 'a'), zone('g1', tables, 'b')],
      });
      if (result.status !== 'ok') throw new Error(result.message);
      const ids = openSlots(tables).map((s) => s.id);
      const seatOf = (g: string) => ids[result.plans[0]!.seats.indexOf(g)]!;
      expect(seatOf('g0')).toMatch(new RegExp(`^a:[TB]${side - 1}$`));
      expect(seatOf('g1')).toMatch(/^b:[TB]0$/);
      expect(result.plans[0]!.neighbors.some((e) => [e.a, e.b].sort().join() === 'g0,g1')).toBe(true);
    }
  });

  it.each([
    ['sans contrainte', []],
    ['avec contraintes', [zone('g0', line, 'a'), zone('g1', line, 'b'), { kind: 'together', a: 'g2', b: 'g0' }] as Constraint[]],
  ])('donne le même top 3 qu’une énumération naïve avec des places libres, %s', (_, constraints) => {
    function* arrangements(seats: number, guests: number[]): Generator<number[]> {
      const plan = new Array<number>(seats).fill(-1);
      function* put(k: number): Generator<number[]> {
        if (k === guests.length) { let e = guests.length; yield plan.map((g) => (g < 0 ? e++ : g)); return; }
        for (let s = 0; s < seats; s++) {
          if (plan[s] !== -1) continue;
          plan[s] = k;
          yield* put(k + 1);
          plan[s] = -1;
        }
      }
      yield* put(0);
    }
    for (let seed = 0; seed < 4; seed++) {
      const model = buildModel({ ...randomProblem({ shape: 'layout', tables: line }, 5, seed), constraints });
      expect(model.n).toBe(8);
      const best = new Map<string, number>();
      for (const p of arrangements(8, [0, 1, 2, 3, 4])) {
        if (isFeasible(model, p)) best.set(canonicalKey(model, p), evaluate(model, p).score);
      }
      const expected = [...best.values()].sort((a, b) => b - a).slice(0, 3).map((x) => expect.closeTo(x, 9));
      expect(searchExhaustive(model).map((c) => c.score)).toEqual(expected);
      const start = findFeasible(model);
      if (typeof start === 'string') throw new Error(start);
      model.settings.annealing = { ...model.settings.annealing, iterations: 20_000 };
      expect(searchAnnealing(model, start)[0]!.score).toEqual(expected[0]);
    }
  });

  it('respecte les tables imposées avec beaucoup de convives', () => {
    const tables = [rect('a', 5, 1), rect('b', 2, 2, 210), circle('c', 6, 0, 45 + halfSize(circle('c', 6)).x)];
    const slots = openSlots(tables);
    const n = slots.length - 2;
    for (let seed = 0; seed < 5; seed++) {
      const constraints = ['g0', 'g1', 'g2', 'g3'].map((g, i) => zone(g, tables, ['a', 'b', 'c', 'b'][i]!));
      const problem: Problem = { ...randomProblem({ shape: 'layout', tables }, n, seed), constraints };
      const result = solve({ ...problem, settings: { annealing: { restarts: 2, iterations: 10_000, tStart: 2, tEnd: 0.01 } } });
      if (result.status !== 'ok') throw new Error(result.message);
      for (const plan of result.plans) {
        expect(plan.seats.filter((x) => x === null)).toHaveLength(2);
        expect(['g0', 'g1', 'g2', 'g3'].map((g) => slots[plan.seats.indexOf(g)]!.table)).toEqual(['a', 'b', 'c', 'b']);
      }
    }
  });

  it('ne propose pas trois fois le même plan à une rotation près, table par table', () => {
    const tables = [circle('a', 5), circle('b', 5, 400)];
    const model = buildModel(randomProblem({ shape: 'layout', tables }, 10, 2));
    const result = searchExhaustive(model);
    expect(model.symmetryGroups.map((g) => g.length)).toEqual([10, 10]);
    expect(new Set(result.map((c) => c.key)).size).toBe(3);
  });

  it('signale une table trop petite, sans délai', () => {
    const tables = [rect('a', 7, 1), rect('b', 1, 1, 255)];
    const constraints = Array.from({ length: 5 }, (_, i) => zone(`g${i}`, tables, 'b'));
    const result = solve({ guests: plainGuests(14), table: { shape: 'layout', tables }, constraints });
    expect(result).toMatchObject({ status: 'impossible', message: '5 personnes doivent être à b, qui n\'a que 3 places.' });
    const mixed: Constraint[] = [...constraints.slice(0, 3), { kind: 'notAtEnd', guest: 'g0' }, { kind: 'notAtEnd', guest: 'g1' }, { kind: 'notAtEnd', guest: 'g2' }];
    expect(solve({ guests: plainGuests(14), table: { shape: 'layout', tables }, constraints: mixed }).status).toBe('impossible');
  });

  it('refuse s’il manque des places', () => {
    expect(() => solve({ guests: plainGuests(9), table: { shape: 'layout', tables: line } })).toThrow(/8 place/);
  });
});
