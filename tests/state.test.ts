import { describe, expect, it } from 'vitest';
import { solve } from '../src/solver.ts';
import { derivedLinks, editPair, pairEntries, toProblem } from '../src/state/derived.ts';
import {
  addGuests, addTable, emptyState, moveTable, reconcile, removeGuest, removeTable, resizeTable, seatIds, setLock, singleTable, tableSpec,
  toggleSlot, type AppState,
} from '../src/state/model.ts';
import { parseState } from '../src/state/parse.ts';
import { buildTable } from '../src/table.ts';
import { InputError, type LayoutTable } from '../src/types.ts';
import { exampleState as shownExample } from '../src/ui/example.ts';
import { exampleState } from './example.ts';
import { buildScene, CARD } from '../src/ui/plan/scene.ts';


describe('état', () => {
  it('ajoute une liste collée, sans réutiliser un identifiant', () => {
    const s = addGuests(addGuests(emptyState(), 'Ana\n Bob ,\n\nCléo; '), 'Dan');
    expect(s.guests.map((g) => g.name)).toEqual(['Ana', 'Bob', 'Cléo', 'Dan']);
    expect(new Set(s.guests.map((g) => g.id)).size).toBe(4);
  });

  it('retire un invité avec ses relations et son verrou', () => {
    const s = removeGuest(setLock(exampleState(), 0, 'g3'), 'g3');
    expect(s.pairs.some((p) => p.a === 'g3' || p.b === 'g3')).toBe(false);
    expect(s.locks).toEqual([]);
  });

  it('ne verrouille qu’une personne par siège et un siège par personne', () => {
    let s = setLock(setLock(exampleState(), 0, 'g1'), 1, 'g2');
    s = setLock(s, 1, 'g1');
    expect(s.locks).toEqual([{ guest: 'g1', seat: 1 }]);
    expect(setLock(s, 1, undefined).locks).toEqual([]);
  });

  it('efface les verrous seulement si les sièges changent', () => {
    const s = setLock(exampleState(), 0, 'g1');
    expect(reconcile(s, { ...s, lambda: 2 })).toMatchObject({ cleared: false, state: { locks: s.locks } });
    expect(reconcile(s, { ...s, shape: 'round' })).toMatchObject({ cleared: true, state: { locks: [] } });
    expect(reconcile(s, addGuests(s, 'Zoé'))).toMatchObject({ cleared: false, state: { locks: s.locks } });
  });

  it.each(['round', 'rect'] as const)('la table %s a un siège par invité, sans cartes superposées', (shape) => {
    for (const ends of [0, 1, 2] as const) {
      for (let n = 1; n <= 30; n++) {
        const guests = Array.from({ length: n }, (_, i) => ({ id: `g${i}`, name: '' }));
        const spec = tableSpec({ ...emptyState(), guests, shape, ends });
        expect(buildTable(spec).n).toBe(n);
        const { seats } = buildScene(spec, { pitch: 45 });
        expect(seats).toHaveLength(n);
        seats.forEach((a, i) => seats.slice(i + 1).forEach((b) => {
          expect(Math.abs(a.x - b.x) >= CARD.w || Math.abs(a.y - b.y) >= CARD.h).toBe(true);
        }));
      }
    }
  });
});

describe('liens de parenté', () => {
  it('complète le nom d’une paire saisie sans toucher à ses valeurs', () => {
    const s = exampleState();
    s.pairs = [
      { a: 'g1', b: 'g3', type: 'family', role: 'parent' },
      { a: 'g3', b: 'g5', type: 'family', role: 'parent' },
      { a: 'g5', b: 'g1', type: 'family', closeness: 0.25, quality: -1 },
    ];
    expect(toProblem(s).relations).toContainEqual(
      { a: 'g5', b: 'g1', type: 'family', role: 'grandchild', closeness: 0.25, quality: -1 });
    expect(toProblem(s).relations).toHaveLength(3);
  });

  it('n’ajoute les liens déduits que s’ils sont activés', () => {
    const s = exampleState();
    expect(derivedLinks(s).added.length).toBeGreaterThan(0);
    expect(toProblem(s).relations!.length).toBe(s.pairs.length + derivedLinks(s).added.length);
    expect(toProblem({ ...s, useDerived: false }).relations).toHaveLength(s.pairs.length);
  });
});

describe('plusieurs tables', () => {
  const at = (s: AppState, guest: string) => seatIds(s)[s.locks.find((l) => l.guest === guest)!.seat];

  it.each([['rect', 2], ['rect', 1], ['rect', 0], ['round', 0]] as const)('ajouter une table garde les places de la première (%s, %i)', (shape, ends) => {
    for (const extra of ['', 'Zoé']) {
      const before = addGuests({ ...exampleState(), shape, ends }, extra);
      const last = before.guests.length - 1;
      const s = addTable(setLock(before, 0, 'g1'), 'square');
      expect(s.layout!.tables).toHaveLength(2);
      expect(at(s, 'g1')).toBe(shape === 'round' ? 't1:O0' : 't1:T0');
      expect(seatIds(s).filter((id) => id.startsWith('t1:')).length).toBeGreaterThanOrEqual(last - 1);
      expect(parseState(JSON.stringify(s))).toEqual(s);
    }
  });

  it('les verrous suivent leur siège, et disparaissent avec lui', () => {
    const s = addTable(exampleState(), 'rect');
    const locked = setLock(s, seatIds(s).indexOf('t2:R0'), 'g2');
    const wider = reconcile(locked, resizeTable(locked, { ...locked.layout!.tables[0]!, across: 5 } as LayoutTable));
    expect(wider.cleared).toBe(false);
    expect(at(wider.state, 'g2')).toBe('t2:R0');
    const third = addTable(locked, 'square');
    expect(third.locks).toEqual([]);
    expect(reconcile(locked, removeTable(locked, 't2'))).toMatchObject({ cleared: true, state: { locks: [] } });
  });

  it('impose une table à un invité, jusqu’à la suppression de celle-ci', () => {
    let s = addTable(exampleState(), 'rect');
    s = { ...s, guests: s.guests.map((g) => (g.id === 'g1' ? { ...g, table: 't2' } : g)) };
    const result = solve(toProblem(s));
    if (result.status !== 'ok') throw new Error(result.message);
    for (const plan of result.plans) expect(seatIds(s)[plan.seats.indexOf('g1')]).toMatch(/^t2:/);
    expect(removeTable(s, 't2').guests[0]).not.toHaveProperty('table');
    expect(singleTable(s)).toEqual(exampleState());
  });

  it('retire et remet une place', () => {
    const s = addTable(exampleState(), 'round');
    const without = toggleSlot(s, 't1:T0');
    expect(seatIds(without)).toHaveLength(seatIds(s).length - 1);
    expect(toggleSlot(without, 't1:T0')).toEqual(s);
  });

  it('relit un assemblage où il manque des places', () => {
    const s = addGuests(addTable(exampleState(), 'square'), 'A,B,C,D,E,F,G,H');
    expect(seatIds(s).length).toBeLessThan(s.guests.length);
    expect(parseState(JSON.stringify(s))).toEqual(s);
  });

  it('refuse un assemblage invalide', () => {
    const s = addTable(exampleState(), 'square');
    const [a, b] = s.layout!.tables as [LayoutTable, LayoutTable];
    for (const layout of [
      { tables: [], closed: [] }, { tables: [a, a], closed: [] }, { tables: [a, { ...b, across: -1 }], closed: [] },
      { tables: [a, { ...b, x: null }], closed: [] },
    ]) expect(() => parseState(JSON.stringify({ ...s, layout }))).toThrow(InputError);
    expect(() => parseState(JSON.stringify({ ...s, guests: [{ ...s.guests[0], table: 't9' }], pairs: [] }))).toThrow(InputError);
  });

  it('ne superpose pas les cartes des tables collées', () => {
    let s = exampleState();
    for (const kind of ['rect', 'square', 'round'] as const) s = addTable(s, kind);
    const [first] = s.layout!.tables as [LayoutTable];
    for (const x of [-120, -90, -60, -30, 0, 30, 60, 90, 120]) {
      for (const id of ['t2', 't3', 't4']) {
        const moved = moveTable(s, id, { x: first.x + x, y: 160 });
        const { seats } = buildScene(tableSpec(moved), { pitch: 45 });
        seats.forEach((a, i) => seats.slice(i + 1).forEach((b) => {
          const clear = Math.abs(a.x - b.x) >= CARD.w || Math.abs(a.y - b.y) >= CARD.h;
          expect(clear, `${id} ${x} : ${a.id} / ${b.id}`).toBe(true);
        }));
      }
    }
  });
});

describe('relations automatiques', () => {
  const family = (): AppState => ({
    ...addGuests(emptyState(), 'Papa, Maman, Léo, Zoé'),
    pairs: [
      { a: 'g1', b: 'g3', type: 'family', role: 'parent' },
      { a: 'g4', b: 'g1', type: 'family', role: 'child' },
      { a: 'g1', b: 'g2', type: 'family', role: 'spouse' },
    ],
  });
  const find = (s: AppState, a: string, b: string) =>
    pairEntries(s).find(({ pair: p }) => [p.a, p.b].sort().join() === [a, b].join())!;

  it('apparaissent avec les autres et suivent les liens saisis', () => {
    const s = family();
    expect(pairEntries(s)).toHaveLength(6);
    expect(find(s, 'g3', 'g4')).toMatchObject({ stored: false, pair: { role: 'sibling' } });
    expect(find(s, 'g2', 'g3')).toMatchObject({ stored: false, pair: { a: 'g2', role: 'parentPartner' } });
    expect(pairEntries({ ...s, pairs: s.pairs.slice(0, 1) })).toHaveLength(1);
  });

  it('gardent leur lien déduit quand on ne corrige que l’entente', () => {
    const s = editPair(family(), find(family(), 'g3', 'g4').pair, { quality: -0.5 });
    expect(s.pairs.at(-1)).toEqual({ a: 'g3', b: 'g4', type: 'family', closeness: 0.75, quality: -0.5 });
    expect(find(s, 'g3', 'g4')).toMatchObject({ stored: true, derived: true, pair: { role: 'sibling', quality: -0.5 } });
  });

  it('servent de base à d’autres déductions une fois corrigées', () => {
    const s = editPair(family(), find(family(), 'g2', 'g3').pair, { role: 'parent' });
    expect(find(s, 'g2', 'g3')).toMatchObject({ stored: true, derived: false, pair: { a: 'g2', role: 'parent' } });
    expect(parseState(JSON.stringify(s))).toEqual(s);
  });
});

describe('import', () => {
  it('relit les données de la version précédente sans rien perdre', () => {
    const { useDerived: _, ...old } = {
      ...exampleState(),
      pairs: [{ a: 'g1', b: 'g2', type: 'family' as const, link: 'père et fils', closeness: 1, quality: 0.5 }],
    };
    expect(parseState(JSON.stringify(old))).toEqual({ ...old, useDerived: true });
  });

  const edit = (change: Partial<Record<keyof AppState, unknown>>) => JSON.stringify({ ...exampleState(), ...change });

  it('relit exactement ce qui a été exporté', () => {
    const s = setLock(exampleState(), 3, 'g2');
    s.guests[2]!.notAtEnd = true;
    expect(toProblem(s).constraints).toContainEqual({ kind: 'notAtEnd', guest: 'g3' });
    expect(parseState(JSON.stringify(s))).toEqual(s);
    expect(parseState(JSON.stringify(emptyState()))).toEqual(emptyState());
  });

  it.each([
    ['pas du JSON', '{'],
    ['tableau', '[]'],
    ['version inconnue', edit({ version: 2 })],
    ['invité sans nom', edit({ guests: [{ id: 'g1' }], pairs: [] })],
    ['besoin inconnu', edit({ guests: [{ id: 'g1', name: 'A', needs: ['x'] }], pairs: [] })],
    ['relation avec un inconnu', edit({ pairs: [{ a: 'g1', b: 'g99' }] })],
    ['âge impossible', edit({ guests: [{ id: 'g1', name: 'A', age: -4 }], pairs: [] })],
    ['siège inexistant', edit({ locks: [{ guest: 'g1', seat: 50 }] })],
    ['relations sans invités', edit({ guests: [] })],
  ])('refuse : %s', (_, json) => {
    expect(() => parseState(json)).toThrow(InputError);
  });
});

it('le repas d’exemple a une solution', () => {
  expect(solve(toProblem(exampleState())).status).toBe('ok');
});

it("le repas d'exemple de l'application se lit sans correction et a un plan", () => {
  const s = shownExample();
  expect(parseState(JSON.stringify(s))).toEqual(s);
  expect(solve(toProblem(s)).status).toBe('ok');
});
