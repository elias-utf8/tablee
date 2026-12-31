import type { SolverReply } from '../src/state/worker-client.ts';
import { solve } from '../src/solver.ts';
import type { Problem, SolveResult } from '../src/types.ts';

/** Stockage en mémoire partagé par plusieurs « onglets », avec un quota réglable. */
export class FakeStorage implements Storage {
  data = new Map<string, string>();
  /** Clés dont l'écriture échoue. */
  refuses: (key: string) => boolean = () => false;
  tabs: EventTarget[] = [];
  get length() { return this.data.size; }
  key(i: number) { return [...this.data.keys()][i] ?? null; }
  getItem(key: string) { return this.data.get(key) ?? null; }
  setItem(key: string, value: string) {
    if (this.refuses(key)) throw new DOMException('plein', 'QuotaExceededError');
    this.data.set(key, value);
  }
  removeItem(key: string) { this.data.delete(key); }
  clear() { this.data.clear(); }
  /** Prévient un onglet d'un changement, comme le ferait le navigateur pour les autres. */
  tell(tab: EventTarget, key: string | null = 'seat-m') { tab.dispatchEvent(Object.assign(new Event('storage'), { key })); }
}

/** Calcul commandé à la main : `calls[i].reply(…)`. */
export function manualSolver() {
  const calls: { problem: Problem; reply: (r: SolverReply) => void; stopped: boolean }[] = [];
  const solver = (problem: Problem, reply: (r: SolverReply) => void) => {
    const call = { problem, reply, stopped: false };
    calls.push(call);
    return () => { call.stopped = true; };
  };
  return { calls, solver };
}

/** Vrai calcul, court, dont la réponse arrive après `ms`. */
export function quickSolver(ms = 50) {
  const problems: Problem[] = [];
  const solver = (problem: Problem, reply: (r: SolverReply) => void) => {
    problems.push(problem);
    const annealing = { restarts: 2, iterations: 4000, tStart: 2, tEnd: 0.01 };
    const timer = setTimeout(() => reply({ result: solve({ ...problem, settings: { ...problem.settings, exhaustiveUpTo: 6, annealing } }) }), ms);
    return () => clearTimeout(timer);
  };
  return { problems, solver };
}

/** Résultat minimal mais valide pour ce problème. */
export function resultFor(problem: Problem, score: number, plans = 1): { result: SolveResult } {
  const seats = problem.table.shape === 'rect' ? problem.table.top + problem.table.bottom + problem.table.left + problem.table.right : problem.guests.length;
  const plan = (k: number) => ({
    seats: Array.from({ length: seats }, (_, i) => problem.guests[i]?.id ?? null), score: score - k,
    satisfaction: {}, neighbors: [], unmetNeeds: [],
  });
  return { result: { status: 'ok', method: 'annealing', optimal: false, plans: Array.from({ length: plans }, (_, k) => plan(k)) } };
}
