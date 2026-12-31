import { expect, test } from 'vitest';
import { setLock, setShape, type Action } from '../../src/state/actions.ts';
import { AUTO_TABLE, emptyState, seatIds, type AppState } from '../../src/state/model.ts';
import { parseState } from '../../src/state/parse.ts';
import {
  changeTable, fixTable, followGuests, layoutOf, reshape, sideCounts, turnTable, withBothSides, withSide, type Counts, type RectTable, type Side,
} from '../../src/ui/inspector/table-logic.ts';

const meal = (n: number, more: Partial<AppState> = {}): AppState => ({
  ...emptyState(), guests: Array.from({ length: n }, (_, i) => ({ id: `g${i + 1}`, name: `Invité ${i + 1}` })), ...more,
});
const counts = (s: AppState): Counts => { const { tables, closed } = layoutOf(s); return sideCounts(tables[0] as RectTable, closed); };
const run = (s: AppState, ...list: Action[]) => list.reduce((x, action) => {
  const step = action(x);
  expect(step.refused).toBeUndefined();
  return parseState(JSON.stringify(step.state));
}, s);
const idOf = (s: AppState) => (s.layout ? s.layout.tables[0]!.id : AUTO_TABLE);
const side = (s: AppState, where: Side, n: number) => run(s, changeTable(idOf(s), (t, shut) => withSide(t as RectTable, shut, where, n)));
const both = (s: AppState, n: number) => run(s, changeTable(idOf(s), (t, shut) => withBothSides(t as RectTable, shut, 'top', n)));

test('trois places de chaque côté et une seule en bout', () => {
  const s = side(both(meal(8), 3), 'left', 0);
  expect(counts(s)).toEqual({ top: 3, bottom: 3, left: 0, right: 1 });
  expect(seatIds(s)).toHaveLength(7);
  // La table automatique y arrive aussi, avec sept invités.
  expect(counts(run(meal(7), setShape('rect', 1)))).toEqual({ top: 3, bottom: 3, left: 0, right: 1 });
});

test('changer un côté ne touche jamais les autres', () => {
  let s = run(meal(9), fixTable());
  let expected = counts(s);
  // Une suite de réglages sans motif, reproductible.
  for (let i = 0, x = 7; i < 200; i++) {
    x = (x * 1103515245 + 12345) % 2147483648;
    const where = (['top', 'right', 'bottom', 'left'] as const)[x % 4]!;
    const n = Math.floor(x / 64) % 7;
    if (Object.entries(expected).every(([k, v]) => (k === where ? n : v) === 0)) continue;
    s = side(s, where, n);
    expected = { ...expected, [where]: n };
    expect(counts(s)).toEqual(expected);
    // Aucune place retirée ne reste enregistrée hors de la table.
    const t = s.layout!.tables[0] as RectTable;
    expect([t.across, t.down]).toEqual([Math.max(expected.top, expected.bottom), Math.max(expected.left, expected.right)]);
  }
});

test('réduire le grand côté ne laisse pas de trou, et chacun garde sa chaise', () => {
  // Neuf invités : quatre places en haut, trois en bas.
  const s = run(meal(9), setLock(1, 'g1'), setLock(0, 'g2'));
  const step = changeTable(AUTO_TABLE, (t, shut) => withSide(t as RectTable, shut, 'top', 3))(s);
  expect(step.state.layout!.closed).toEqual([]);
  expect(counts(step.state)).toEqual({ top: 3, bottom: 3, left: 1, right: 1 });
  expect(step.state.locks).toEqual([{ guest: 'g1', seat: 0 }]);
  expect(step.lost.locks).toEqual([{ guest: 'g2', seat: 0 }]);
});

test('fixer la table automatique garde les places réservées', () => {
  for (const shape of ['rect', 'round'] as const) for (const ends of [0, 1, 2] as const) for (let n = 1; n <= 9; n++) {
    const s = run(meal(n, { shape, ends }), setLock(n - 1, 'g1'));
    const fixed = fixTable()(s);
    expect(fixed.state.locks).toEqual(s.locks);
    expect(fixed.lost.locks).toEqual([]);
    expect(seatIds(fixed.state)).toHaveLength(n);
    const back = followGuests()(fixed.state);
    expect(back.state.layout).toBeUndefined();
    expect(back.state.locks).toEqual(s.locks);
  }
});

test('un quart de tour emmène les places réservées, et quatre reviennent au départ', () => {
  const s = run(side(run(meal(7), setShape('rect', 1)), 'bottom', 2), setLock(0, 'g1'), setLock(3, 'g2'));
  const id = idOf(s);
  const slots = (x: AppState) => Object.fromEntries(x.locks.map((l) => [l.guest, seatIds(x)[l.seat]!.split(':')[1]]));
  expect(slots(s)).toEqual({ g1: 'T0', g2: 'R0' });
  const once = run(s, turnTable(id));
  expect(counts(once)).toEqual({ top: 0, right: 3, bottom: 1, left: 2 });
  expect(slots(once)).toEqual({ g1: 'R0', g2: 'B0' });
  const four = run(once, turnTable(id), turnTable(id), turnTable(id));
  expect(counts(four)).toEqual(counts(s));
  expect(slots(four)).toEqual(slots(s));
});

test('changer de forme garde au moins autant de places', () => {
  for (let n = 1; n <= 30; n++) for (const kind of ['rect', 'square', 'round'] as const) {
    const s = meal(n);
    const next = run(s, changeTable(AUTO_TABLE, (t, shut) => reshape(t, shut, kind)));
    expect(seatIds(next).length).toBeGreaterThanOrEqual(n);
  }
});

test('une table trop grande est refusée sans rien changer', () => {
  const s = meal(100);
  const step = fixTable()(s);
  expect(step.refused).toMatch(/30 places/);
  expect(step.state).toBe(s);
});
