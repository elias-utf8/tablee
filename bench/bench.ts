import { solve } from '../src/solver.ts';
import { randomProblem, rect, round } from '../tests/helpers.ts';

// `ecart` : différence entre le meilleur et le pire score selon la graine. Un écart
// non nul montre que le recuit ne trouve pas toujours le même plan.
const rows = [];
for (const [shape, table] of [['rectangle', rect], ['ronde', round]] as const) {
  for (const n of [10, 12, 20, 30]) {
    const problem = randomProblem(table(n), n, 42);
    const times: number[] = [];
    const scores: number[] = [];
    let method = '';
    for (let seed = 1; seed <= 5; seed++) {
      const start = performance.now();
      const result = solve({ ...problem, settings: { ...problem.settings, seed } });
      times.push(performance.now() - start);
      if (result.status !== 'ok') throw new Error(result.message);
      method = result.method;
      scores.push(result.plans[0]!.score);
    }
    times.sort((a, b) => a - b);
    rows.push({
      table: shape,
      convives: n,
      methode: method,
      'temps median (s)': Number((times[2]! / 1000).toFixed(2)),
      'meilleur score': Number(Math.max(...scores).toFixed(3)),
      ecart: Number((Math.max(...scores) - Math.min(...scores)).toFixed(3)),
    });
  }
}
console.table(rows);
