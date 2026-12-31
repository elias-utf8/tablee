import { FORMULA } from '../affinity.ts';
import type { Plan, SolveResult } from '../types.ts';
import { createCell, type Readable } from './cell.ts';
import { capacity, solvingKey, toProblem } from './derived.ts';
import { seatingKey } from './model.ts';
import { adapt, carry, chosenPlan, complete, completeStart, movedGuests, readOutcome, withPlans, type Outcome } from './outcome.ts';
import type { Store } from './store.ts';
import type { Solver } from './worker-client.ts';

export type { Outcome } from './outcome.ts';

/** Effet du dernier calcul terminé, à comparer par `id`. */
export interface PlanChange {
  id: number;
  /** `auto` : après une modification. `run` : demandé. `retry` : recherche d'un meilleur plan. */
  reason: 'auto' | 'run' | 'retry';
  /** Invités dont les voisins ont changé par rapport au plan affiché avant. */
  moved: readonly string[];
  /** Vrai si le calcul suit « Annuler », « Rétablir » ou un import : ne rien annoncer. */
  quiet: boolean;
}

export interface SolvingView {
  /** `waiting` : fin de saisie attendue avant un calcul automatique. */
  phase: 'idle' | 'waiting' | 'running';
  auto: boolean;
  /** Dernier résultat. `impossible` et `undetermined` ont un `message`. */
  result: SolveResult | undefined;
  plans: readonly Plan[];
  planIndex: number;
  /** Plan à dessiner. `plan.seats[i]` correspond à `seatIds(state)[i]`. */
  plan: Plan | undefined;
  /** Le plan dessiné ne tient pas compte des dernières modifications, ou les règles sont impossibles. */
  stale: boolean;
  /** Plan reporté sur des places qui ont changé, en attendant le calcul : sans voisins ni besoins. */
  provisional: boolean;
  /** Proposer « Mettre à jour » : rien ne sera recalculé sans `run()`. */
  needsUpdate: boolean;
  change: PlanChange | undefined;
  /** `worker` : proposer de recharger la page. `input` : données à corriger. */
  error: { kind: 'worker' | 'input'; message: string } | undefined;
  canRun: boolean;
  /** Vrai si « Chercher un meilleur plan » a un sens : plan à jour, pas prouvé le meilleur. */
  canRetry: boolean;
}

export type RetryOutcome = 'better' | 'same' | 'cancelled' | 'failed';

export interface Solving extends Readable<SolvingView> {
  /** Calcule pour l'état actuel, à partir du plan affiché. Ne fait rien si le résultat est à jour. */
  run(): void;
  /** Repart au hasard avec une autre graine, et ne garde le résultat que s'il est meilleur. */
  retry(): Promise<RetryOutcome>;
  cancel(): void;
  /** Choisir un autre plan que le premier suspend le calcul automatique jusqu'à `run()`. */
  choosePlan(index: number): void;
  setAuto(auto: boolean): void;
}

export interface SolvingOptions {
  solver: Solver;
  /** Calcul automatique, activé par défaut. */
  auto?: boolean;
  /** Attente après la dernière frappe, en millisecondes. */
  delay?: number;
  saved?: unknown;
  save?: (outcome: Outcome) => void;
}

const WORKER_ERROR = "Le calcul n'a pas pu démarrer. Rechargez la page, puis réessayez : vos données sont conservées.";
/** Autant d'états que l'historique, pour qu'« Annuler » retrouve le résultat affiché. */
const REMEMBERED = 100;
const NO_PLANS: readonly Plan[] = [];

const bestScore = (r: SolveResult | undefined) => (r?.status === 'ok' ? r.plans[0]!.score : -Infinity);

export function createSolving(store: Store, options: SolvingOptions): Solving {
  const { solver, delay = 600, save } = options;
  let auto = options.auto ?? true;
  /**
   * Résultat affiché pour chaque état visité, par `solvingKey`. Il est à jour si sa
   * propre clé est la même ; sinon c'est le plan d'avant, resté à l'écran.
   */
  const seen = new Map<string, Outcome>();
  let shown = readOutcome(options.saved);
  let lastSaved = shown;
  let current = '';
  let change: PlanChange | undefined;
  let job: { key: string; seating: string; stop: () => void; settle?: (r: RetryOutcome) => void } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let error: { key: string; value: NonNullable<SolvingView['error']> } | undefined;

  const remember = (key: string, o: Outcome) => {
    seen.delete(key);
    seen.set(key, o);
    if (seen.size > REMEMBERED) seen.delete(seen.keys().next().value!);
  };

  /** Met `shown` en accord avec l'état actuel. */
  const sync = () => {
    const state = store.get();
    const key = solvingKey(state);
    if (key === current && (shown === undefined || seen.get(key) === shown)) return;
    // Une frappe remplace l'étape précédente : personne n'y reviendra.
    if (key !== current && store.lastChange().merged) seen.delete(current);
    current = key;
    const known = seen.get(key);
    if (known?.key === key) { shown = known; return; }
    const from = known ?? shown;
    shown = from && (adapt(from, state) ?? (from.key === key || carry(withPlans(from), state) ? from : undefined));
    if (shown) remember(key, shown);
  };

  const compute = (): SolvingView => {
    sync();
    const state = store.get();
    const fresh = shown?.key === current;
    const good = withPlans(shown);
    const canRun = state.guests.length > 0 && capacity(state).missing === 0;
    const provisional = good !== undefined && good.seating !== seatingKey(state);
    let plans = good?.result.status === 'ok' ? good.result.plans : NO_PLANS;
    let planIndex = good?.planIndex ?? 0;
    if (provisional) {
      const seats = carry(good, state);
      plans = seats ? [{ ...chosenPlan(good)!, seats, neighbors: [], across: [], unmetNeeds: [] }] : NO_PLANS;
      planIndex = 0;
    }
    const failed = error?.key === current;
    return {
      phase: job ? 'running' : timer !== undefined ? 'waiting' : 'idle',
      auto, plans, planIndex, plan: plans[planIndex], change,
      result: fresh || !provisional ? shown?.result : undefined,
      stale: plans.length > 0 && !(fresh && good === shown),
      provisional: provisional && plans.length > 0,
      needsUpdate: canRun && !fresh && !job && timer === undefined,
      error: failed ? error!.value : undefined,
      canRun, canRetry: canRun && fresh && shown!.result.status === 'ok' && !shown!.result.optimal,
    };
  };

  /** Plan 2 ou 3 choisi et encore dessinable : ne pas le remplacer sans accord. */
  const isHeld = () => shown?.held === true && shown.seating === seatingKey(store.get());

  const cell = createCell(compute());
  const refresh = () => {
    cell.set(compute());
    if (shown && shown !== lastSaved) save?.(shown);
    lastSaved = shown;
  };

  const unschedule = () => { clearTimeout(timer); timer = undefined; };
  const abandon = () => {
    unschedule();
    const old = job;
    job = undefined;
    old?.stop();
    old?.settle?.('cancelled');
  };

  const start = (
    seed: number, reason: PlanChange['reason'] | 'complete', quiet: boolean, onResult: (result: SolveResult) => void, settle?: (r: RetryOutcome) => void,
  ) => {
    abandon();
    const state = store.get();
    const key = solvingKey(state);
    const problem = toProblem(state);
    const before = chosenPlan(withPlans(shown));
    // Une recherche supplémentaire doit explorer ailleurs, pas autour du plan affiché.
    const seats = reason === 'retry' ? undefined : carry(withPlans(shown), state);
    error = undefined;
    const mine: NonNullable<typeof job> = { key, seating: seatingKey(state), stop: () => {}, ...(settle && { settle }) };
    job = mine;
    mine.stop = solver({
      ...problem, settings: { ...problem.settings, seed }, ...(seats && { start: completeStart(seats, state) }),
    }, (reply) => {
      // Une réponse abandonnée ne doit rien changer.
      if (job !== mine) return;
      job = undefined;
      if ('result' in reply) {
        onResult(reply.result);
        const after = chosenPlan(seen.get(key));
        if (after && reason !== 'complete') change = { id: (change?.id ?? 0) + 1, reason, quiet, moved: before ? movedGuests(before, after) : [] };
      } else {
        error = { key, value: 'crashed' in reply ? { kind: 'worker', message: WORKER_ERROR } : { kind: 'input', message: reply.error } };
        settle?.('failed');
      }
      refresh();
    });
    refresh();
  };

  const isFresh = () => shown?.key === solvingKey(store.get());

  const launch = (reason: 'auto' | 'run', quiet = false) => {
    const state = store.get();
    const key = solvingKey(state);
    if (!cell.get().canRun || isFresh() || job?.key === key) return;
    const seating = seatingKey(state);
    start(state.seed, reason, quiet, (result) => {
      const base = result.status === 'ok' ? undefined : withPlans(shown);
      shown = { key, seating, result, formula: FORMULA, planIndex: 0, tries: 0, ...(base && { base }) };
      remember(key, shown);
      // Pendant un calcul explicite, l'état a pu changer sans changer de sièges.
      if (current !== key) remember(current, shown);
    });
  };

  /** Une réservation peut écarter les autres plans : en proposer de nouveaux sans déplacer personne. */
  const completePlans = () => {
    const key = solvingKey(store.get());
    if (!auto || job || timer !== undefined || !shown?.short || shown.key !== key || error?.key === key || !cell.get().canRun) return;
    start(store.get().seed, 'complete', true, (result) => {
      if (shown?.key !== key) return;
      shown = complete(shown, result);
      remember(key, shown);
    });
  };

  /** À chaque modification : abandonner un calcul inutile et prévoir le suivant. */
  const follow = () => {
    const { kind } = store.lastChange();
    const state = store.get();
    const key = solvingKey(state);
    // En mode explicite, un calcul reste utile tant que les sièges sont les mêmes.
    if (job && (auto ? job.key !== key : job.seating !== seatingKey(state))) abandon();
    const waiting = timer !== undefined;
    refresh();
    if (kind === 'seed' && waiting) return;
    unschedule();
    if (auto && !job && !isFresh() && !isHeld() && error?.key !== key && cell.get().canRun) {
      if (kind === 'typing') timer = setTimeout(() => { timer = undefined; launch('auto'); refresh(); }, delay);
      else launch('auto', kind !== 'discrete');
    }
    refresh();
    completePlans();
  };
  store.subscribe(follow);
  if (auto) follow();

  return {
    get: cell.get,
    subscribe: cell.subscribe,
    run: () => launch('run'),
    retry: () => new Promise((resolve) => {
      if (!cell.get().canRetry) { resolve('cancelled'); return; }
      const { key } = shown!;
      const seed = store.get().seed + shown!.tries + 1;
      start(seed, 'retry', false, (result) => {
        const before = seen.get(key);
        const better = before?.key === key && bestScore(result) > bestScore(before.result) + 1e-9;
        if (better) {
          const { held: _, ...rest } = before;
          remember(key, { ...rest, result, planIndex: 0, tries: 0 });
        } else if (before) remember(key, { ...before, tries: before.tries + 1 });
        if (current === key) shown = seen.get(key);
        // La graine d'un essai refusé n'est pas gardée : elle redonnerait un moins bon plan.
        if (better && current === key) store.setSeed(seed);
        resolve(better ? 'better' : 'same');
      }, resolve);
    }),
    cancel() { abandon(); refresh(); },
    choosePlan(index) {
      const { result, provisional, plans } = cell.get();
      if (!shown || result?.status !== 'ok' || provisional || !plans[index] || index === shown.planIndex) return;
      // Un calcul en cours remplacerait le plan qu'on vient de choisir.
      if (index > 0) abandon();
      const { held: _, ...rest } = shown;
      shown = { ...rest, planIndex: index, ...(index > 0 && { held: true }) };
      remember(current, shown);
      // Revenir au premier plan relance le calcul automatique s'il était suspendu.
      follow();
    },
    setAuto(next) {
      if (auto === next) return;
      auto = next;
      if (!auto) unschedule();
      follow();
    },
  };
}
