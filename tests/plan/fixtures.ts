import type { LayoutTable, TableSpec } from '../../src/types.ts';

const rect = (id: string, across: number, down: number, x: number, y: number): LayoutTable =>
  ({ id, name: `Table ${id}`, shape: 'rect', across, down, x, y });
const round = (id: string, seats: number, x: number, y: number): LayoutTable => ({ id, name: `Table ${id}`, shape: 'round', seats, x, y });
export const auto = (n: number, ends: 0 | 1 | 2 = 2): TableSpec => ({
  shape: 'rect', top: Math.ceil((n - ends) / 2), bottom: Math.floor((n - ends) / 2), right: ends > 0 ? 1 : 0, left: ends > 1 ? 1 : 0,
});
/** Assemblages : 60 cm par place, 90 cm de profondeur. */
export const LAYOUTS: Record<string, TableSpec> = {
  T: { shape: 'layout', tables: [rect('1', 6, 1, 0, 0), rect('2', 1, 4, 0, 165)] },
  L: { shape: 'layout', tables: [rect('1', 5, 1, 0, 0), rect('2', 1, 4, -105, 165)] },
  U: { shape: 'layout', tables: [rect('1', 7, 1, 0, 0), rect('2', 1, 5, -165, 195), rect('3', 1, 5, 165, 195)] },
  mixte: { shape: 'layout', tables: [rect('1', 3, 1, 0, 0), round('2', 5, 137.7, 0)], closed: ['2:O2'] },
  salle: { shape: 'layout', tables: [0, 1, 2, 3, 4, 5].map((i) => round(String(i + 1), 10, (i % 3) * 340, Math.floor(i / 3) * 340)) },
  longues: { shape: 'layout', tables: [rect('1', 14, 1, 0, 0), rect('2', 14, 1, 0, 260)] },
};
