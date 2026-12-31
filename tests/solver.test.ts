import { describe, expect, it } from 'vitest';
import {
  buildModel, canonicalKey, createRandom, evaluate, findFeasible, isFeasible, searchAnnealing,
  searchExhaustive, solve, SwapState,
} from '../src/solver.ts';
import { InputError, type Constraint, type Problem } from '../src/types.ts';
import { plainGuests, randomProblem, rect, round } from './helpers.ts';

const CONSTRAINTS: Constraint[] = [
  { kind: 'apart', a: 'g0', b: 'g1' },
  { kind: 'together', a: 'g2', b: 'g3' },
  { kind: 'seat', guest: 'g4', seat: 1 },
  { kind: 'notAtEnd', guest: 'g5' },
];

const tables = [
  ['ronde', round],
  ['rectangulaire', rect],
] as const;

function* permutations(items: number[]): Generator<number[]> {
  if (items.length <= 1) { yield items; return; }
  for (const [k, x] of items.entries()) {
    for (const rest of permutations(items.filter((_, i) => i !== k))) yield [x, ...rest];
  }
}

function okPlans(problem: Problem) {
  const result = solve(problem);
  if (result.status !== 'ok') throw new Error(result.message);
  return result.plans;
}

function impossible(problem: Problem) {
  const result = solve(problem);
  if (result.status !== 'impossible') throw new Error(`statut inattendu : ${result.status}`);
  return result;
}

describe.each(tables)('table %s', (_, table) => {
  describe.each([['sans contrainte', []], ['avec contraintes', CONSTRAINTS]])('%s', (_, constraints) => {
    it('l’exhaustif donne le même top 3 qu’une énumération naïve', () => {
      for (let seed = 0; seed < 6; seed++) {
        const spec = { ...table(6), kitchenSeats: [0], accessibleSeats: [2] };
        const model = buildModel({ ...randomProblem(spec, 6, seed, seed % 2 === 1), constraints });
        const best = new Map<string, number>();
        for (const p of permutations([0, 1, 2, 3, 4, 5])) {
          if (isFeasible(model, p)) best.set(canonicalKey(model, p), evaluate(model, p).score);
        }
        const expected = [...best.values()].sort((a, b) => b - a).slice(0, 3);
        const found = searchExhaustive(model);
        expect(found.map((c) => c.score)).toEqual(expected.map((x) => expect.closeTo(x, 9)));
      }
    });

    it.each([6, 7, 8, 9])('le recuit retrouve l’optimum exhaustif à %i convives', (n) => {
      for (let seed = 0; seed < 3; seed++) {
        const model = buildModel({ ...randomProblem(table(n), n, 100 + seed, true), constraints });
        model.settings.annealing = { ...model.settings.annealing, iterations: 20_000 };
        const start = findFeasible(model);
        if (typeof start === 'string') throw new Error(start);
        const found = searchAnnealing(model, start);
        expect(found[0]!.score).toBeCloseTo(searchExhaustive(model)[0]!.score, 9);
      }
    });
  });

  it.each([7, 14])('respecte toujours les contraintes à %i convives', (n) => {
    const settings = { annealing: { restarts: 2, iterations: 5_000, tStart: 2, tEnd: 0.01 } };
    let solved = 0;
    for (let seed = 0; seed < 25; seed++) {
      const random = createRandom(seed);
      const [a, b, c, d, e, f] = Array.from({ length: n }, (_, i) => ({ i, r: random() }))
        .sort((x, y) => x.r - y.r).map((x) => `g${x.i}`) as [string, string, string, string, string, string];
      const seat = Math.floor(random() * n);
      const constraints: Constraint[] = [
        { kind: 'together', a, b }, { kind: 'together', a: b, b: c },
        { kind: 'apart', a: c, b: d }, { kind: 'apart', a: e, b: f },
        { kind: 'seat', guest: e, seat },
      ];
      const problem = { ...randomProblem(table(n), n, seed), constraints, settings };
      const result = solve(problem);
      if (result.status !== 'ok') continue;
      solved++;
      const model = buildModel(problem);
      const neighbors = (plan: { seats: (string | null)[] }, x: string, y: string) =>
        model.table.adjacent[plan.seats.indexOf(x) * n + plan.seats.indexOf(y)] === 1;
      for (const plan of result.plans) {
        expect(new Set(plan.seats).size).toBe(n);
        expect(neighbors(plan, a, b) && neighbors(plan, b, c)).toBe(true);
        expect(neighbors(plan, c, d) || neighbors(plan, e, f)).toBe(false);
        expect(plan.seats[seat]).toBe(e);
      }
    }
    expect(solved).toBe(25);
  });

  it('le score incrémental est égal au score complet', () => {
    const n = 13;
    const model = buildModel({ ...randomProblem(table(n), n, 5, true), constraints: CONSTRAINTS });
    const state = new SwapState(model, Array.from({ length: n }, (_, i) => i));
    const random = createRandom(9);
    for (let step = 0; step < 5_000; step++) {
      const i = Math.floor(random() * n);
      const j = (i + 1 + Math.floor(random() * (n - 1))) % n;
      state.propose(i, j);
      if (random() < 0.5) state.commit(i, j);
      if (step % 50 === 0) expect(Math.abs(state.score - evaluate(model, state.guestAt).score)).toBeLessThan(1e-9);
    }
  });

  it.each([8, 12])('renvoie 3 plans non équivalents à %i convives', (n) => {
    const problem = randomProblem(table(n), n, 3);
    const model = buildModel(problem);
    const plans = okPlans(problem);
    const keys = plans.map((p) => canonicalKey(model, p.seats.map((id) => Number(id!.slice(1)))));
    expect(new Set(keys).size).toBe(3);
    expect(plans[0]!.score).toBeGreaterThanOrEqual(plans[1]!.score);
    expect(plans[1]!.score).toBeGreaterThanOrEqual(plans[2]!.score);
  });

  it('donne le même résultat avec la même graine', () => {
    const problem = randomProblem(table(12), 12, 8);
    expect(solve(problem)).toEqual(solve(problem));
  });
});

describe('contraintes impossibles', () => {
  const base = (n: number, constraints: Constraint[]): Problem =>
    ({ guests: plainGuests(n), table: round(n), constraints });
  const extra: Constraint = { kind: 'apart', a: 'g4', b: 'g5' };

  it.each<[string, Constraint[], RegExp]>([
    ['paire interdite et obligatoire',
      [{ kind: 'apart', a: 'g0', b: 'g1' }, { kind: 'together', a: 'g1', b: 'g0' }], /à la fois/],
    ['deux personnes sur la même place',
      [{ kind: 'seat', guest: 'g0', seat: 2 }, { kind: 'seat', guest: 'g1', seat: 2 }], /même place \(n° 3\)/],
    ['une personne à deux places',
      [{ kind: 'seat', guest: 'g0', seat: 2 }, { kind: 'seat', guest: 'g0', seat: 3 }], /deux places/],
    ['trois voisins obligatoires',
      [1, 2, 3].map((k) => ({ kind: 'together', a: 'g0', b: `g${k}` })), /au plus 2 voisin/],
    ['boucle fermée plus petite que la table',
      [{ kind: 'together', a: 'g0', b: 'g1' }, { kind: 'together', a: 'g1', b: 'g2' }, { kind: 'together', a: 'g2', b: 'g0' }],
      /incompatibles.*G0 à côté de G1/],
    ['places fixes éloignées et voisinage obligatoire',
      [{ kind: 'seat', guest: 'g0', seat: 0 }, { kind: 'seat', guest: 'g1', seat: 4 }, { kind: 'together', a: 'g0', b: 'g1' }],
      /incompatibles/],
  ])('%s', (_, constraints, message) => {
    for (const n of [8, 14]) {
      const result = impossible(base(n, [extra, ...constraints]));
      expect(result.conflicts).toEqual(constraints);
      expect(result.message).toMatch(message);
    }
  });

  it('tient compte de la taille de la table', () => {
    // À 3, tout le monde est voisin de tout le monde.
    const constraints: Constraint[] = [{ kind: 'apart', a: 'g0', b: 'g1' }];
    expect(impossible(base(3, constraints)).conflicts).toEqual(constraints);
    expect(solve(base(4, constraints)).status).toBe('ok');
  });

  it('ne dit pas « impossible » quand le budget est épuisé', () => {
    const problem = base(14, [{ kind: 'together', a: 'g0', b: 'g1' }]);
    expect(solve({ ...problem, settings: { feasibilityBudget: 1 } }).status).toBe('undetermined');
  });
});

describe('jamais en bout de table', () => {
  const never = (...ids: number[]): Constraint[] => ids.map((i) => ({ kind: 'notAtEnd', guest: `g${i}` }));
  const twoEnds = (n: number) => ({ shape: 'rect', top: (n - 2) / 2, bottom: (n - 2) / 2, left: 1, right: 1 }) as const;

  it.each([8, 14])('est respecté dans tous les plans à %i convives', (n) => {
    const ends = [n / 2 - 1, n - 1];
    const ids = Array.from({ length: n - 2 }, (_, i) => i);
    for (let seed = 0; seed < 8; seed++) {
      const problem = randomProblem(twoEnds(n), n, seed);
      // Même si la personne préfère être en bout de table.
      problem.guests[0]!.needs = ['tableEnd'];
      for (const constraints of [never(0), never(...ids)]) {
        const plans = okPlans({ ...problem, constraints, settings: { annealing: { restarts: 2, iterations: 5_000, tStart: 2, tEnd: 0.01 } } });
        expect(plans).toHaveLength(3);
        for (const plan of plans) {
          for (const end of ends) expect(constraints).not.toContainEqual({ kind: 'notAtEnd', guest: plan.seats[end]! });
        }
      }
    }
  });

  it('donne le même top 3 qu’une énumération naïve avec deux bouts', () => {
    for (let seed = 0; seed < 5; seed++) {
      const model = buildModel({ ...randomProblem(twoEnds(6), 6, seed), constraints: never(0, 3) });
      const best = new Map<string, number>();
      for (const p of permutations([0, 1, 2, 3, 4, 5])) {
        if (isFeasible(model, p)) best.set(canonicalKey(model, p), evaluate(model, p).score);
      }
      expect(searchExhaustive(model).map((c) => c.score))
        .toEqual([...best.values()].sort((a, b) => b - a).slice(0, 3).map((x) => expect.closeTo(x, 9)));
    }
  });

  it('est sans effet sur une table ronde', () => {
    expect(solve({ guests: plainGuests(5), table: round(5), constraints: never(0, 1, 2, 3, 4) }).status).toBe('ok');
  });

  it('signale les cas impossibles', () => {
    for (const n of [10, 14]) {
      const all = never(...Array.from({ length: n }, (_, i) => i));
      const result = impossible({ guests: plainGuests(n), table: twoEnds(n), constraints: all });
      expect(result.message).toMatch(/que \d+ place/);
      expect(result.conflicts).toHaveLength(n - 1);
    }
    const locked: Constraint[] = [...never(0), { kind: 'seat', guest: 'g0', seat: 3 }];
    const result = impossible({ guests: plainGuests(8), table: twoEnds(8), constraints: locked });
    expect(result.conflicts).toEqual(locked);
    expect(result.message).toMatch(/G0 jamais en bout de table/);
  });
});

describe('besoins pratiques', () => {
  it('place les convives selon leurs besoins', () => {
    const guests = plainGuests(8);
    guests[0]!.needs = ['tableEnd'];
    guests[1]!.needs = ['kitchen'];
    guests[2]!.needs = ['leftHanded'];
    const [plan] = okPlans({
      guests, table: { shape: 'rect', top: 3, bottom: 3, left: 1, right: 1, kitchenSeats: [4] },
    });
    expect([3, 7]).toContain(plan!.seats.indexOf('g0'));
    expect(plan!.seats[4]).toBe('g1');
    expect([2, 3, 6, 7]).toContain(plan!.seats.indexOf('g2'));
    expect(plan!.unmetNeeds).toEqual([]);
  });

  it('signale un besoin impossible à satisfaire', () => {
    const guests = plainGuests(5);
    guests[0]!.needs = ['tableEnd'];
    const [plan] = okPlans({ guests, table: round(5) });
    expect(plan!.unmetNeeds).toEqual([{ guest: 'g0', need: 'tableEnd', unavailable: true }]);
    expect(plan!.score).toBe(0);
  });
});

describe('cas limites', () => {
  it('renvoie moins de 3 plans s’il n’en existe pas davantage', () => {
    for (const n of [1, 2, 3]) expect(okPlans({ guests: plainGuests(n), table: round(n) })).toHaveLength(1);
  });

  it('gère une table où toutes les places sont fixées', () => {
    const constraints = Array.from({ length: 12 }, (_, i): Constraint => ({ kind: 'seat', guest: `g${i}`, seat: 11 - i }));
    const plans = okPlans({ guests: plainGuests(12), table: round(12), constraints });
    expect(plans).toHaveLength(1);
    expect(plans[0]!.seats[0]).toBe('g11');
  });

  it('refuse les données incohérentes', () => {
    const guests = plainGuests(4);
    const invalid: Problem[] = [
      { guests, table: round(5) },
      { guests: [...guests.slice(1), guests[1]!], table: round(4) },
      { guests, table: round(4), constraints: [{ kind: 'apart', a: 'g0', b: 'inconnu' }] },
      { guests, table: round(4), constraints: [{ kind: 'apart', a: 'g0', b: 'g0' }] },
      { guests, table: round(4), constraints: [{ kind: 'seat', guest: 'g0', seat: 4 }] },
      { guests, table: round(4), relations: [{ a: 'g0', b: 'g1', quality: 2 }] },
      { guests, table: round(4), relations: [{ a: 'g0', b: 'g1' }, { a: 'g1', b: 'g0' }] },
    ];
    for (const problem of invalid) expect(() => solve(problem)).toThrow(InputError);
  });
});

describe('plan de départ', () => {
  const short = { annealing: { restarts: 2, iterations: 3000, tStart: 2, tEnd: 0.01 } };
  it.each([7, 14])('reste en tête tant qu’aucun plan n’est strictement meilleur, à %i convives', (n) => {
    for (let seed = 1; seed <= 6; seed++) {
      const problem = randomProblem(seed % 2 ? round(n) : rect(n), n, seed);
      const settings = { ...problem.settings, ...short };
      const [best] = okPlans({ ...problem, settings });
      // Une image par symétrie vaut autant : elle ne doit pas être retournée.
      const turned = [...best!.seats];
      if (seed % 2) turned.push(turned.shift()!);
      const again = { ...problem, settings: { ...settings, seed: 1 }, start: turned };
      const plans = okPlans(again);
      expect(plans[0]!.score).toBeGreaterThanOrEqual(best!.score - 1e-9);
      if (plans[0]!.score <= best!.score + 1e-9) expect(plans[0]!.seats).toEqual(turned);
      expect(okPlans(again)).toEqual(plans);
      for (const p of plans) expect([...p.seats].sort()).toEqual([...best!.seats].sort());
    }
  });

  it('est ignoré s’il est incomplet ou enfreint une règle', () => {
    const problem: Problem = { guests: plainGuests(6), table: round(6), constraints: [{ kind: 'seat', guest: 'g0', seat: 3 }] };
    const expected = okPlans(problem);
    for (const start of [['g0'], ['g0', 'g1', 'g2', 'g3', 'g4', 'g5'], ['g1', 'g1', 'g2', 'g0', 'g4', 'g5'], ['x', 'g1', 'g2', 'g0', 'g4', 'g5'], [null, 'g1', 'g2', 'g0', 'g4', 'g5']]) {
      expect(okPlans({ ...problem, start })).toEqual(expected);
    }
  });

  it('respecte les places réservées même en rapprochant les autres plans du départ', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const problem = randomProblem(round(7), 7, seed);
      const start = plainGuests(7).map((g) => g.id);
      for (const plan of okPlans({ ...problem, start, constraints: [{ kind: 'seat', guest: 'g2', seat: 2 }] })) expect(plan.seats[2]).toBe('g2');
    }
  });
});

describe('personnes en face et en diagonale', () => {
  it('explique tout le score avec les voisins et ceux qui sont plus loin', () => {
    for (const [table, n] of [[rect(8), 8], [round(8), 8], [rect(14), 14]] as const) {
      const base = randomProblem(table, n, 5);
      const problem: Problem = { ...base, guests: base.guests.map(({ needs: _, ...g }) => g), settings: { ...base.settings, lambda: 0 } };
      const [plan] = okPlans(problem);
      const sum = plan!.neighbors.reduce((s, e) => s + e.affinity, 0) + plan!.across!.reduce((s, e) => s + e.weight * e.affinity, 0);
      expect(plan!.score).toBeCloseTo(sum, 6);
      expect(plan!.across!.length).toBeGreaterThan(0);
      expect(plan!.across!.every((e) => e.weight > 0 && e.weight <= 1)).toBe(true);
    }
  });
});
