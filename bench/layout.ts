import { openSlots } from '../src/layout.ts';
import { solve } from '../src/solver.ts';
import type { LayoutTable } from '../src/types.ts';
import { randomProblem } from '../tests/helpers.ts';

// Trois tables collées en U, avec la moitié des convives imposés à une table.
const tables: LayoutTable[] = [
  { id: 'a', name: 'A', shape: 'rect', across: 9, down: 1, x: 0, y: 0 },
  { id: 'b', name: 'B', shape: 'rect', across: 1, down: 5, x: -225, y: 195 },
  { id: 'c', name: 'C', shape: 'rect', across: 1, down: 5, x: 225, y: 195 },
];
const slots = openSlots(tables);
const n = slots.length - 2;
const constraints = Array.from({ length: Math.floor(n / 2) }, (_, i) => {
  const id = ['a', 'b', 'c'][i % 3]!;
  return { kind: 'zone' as const, guest: `g${i}`, label: `à ${id}`, seats: slots.flatMap((s, k) => (s.table === id ? [k] : [])) };
});
const scores: number[] = [];
const start = performance.now();
for (let seed = 1; seed <= 5; seed++) {
  const problem = randomProblem({ shape: 'layout', tables }, n, 42);
  const result = solve({ ...problem, constraints, settings: { ...problem.settings, seed } });
  if (result.status !== 'ok') throw new Error(result.message);
  scores.push(result.plans[0]!.score);
}
console.log({
  convives: n, places: slots.length, 'temps moyen (s)': Number(((performance.now() - start) / 5000).toFixed(2)),
  'meilleur score': Number(Math.max(...scores).toFixed(3)), ecart: Number((Math.max(...scores) - Math.min(...scores)).toFixed(3)),
});
