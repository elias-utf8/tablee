import type { Plan } from '../../types.ts';
import { toneOf } from '../plan/index.ts';

/** Nombre de choses qui méritent un regard : besoins non satisfaits et ententes difficiles. */
export const concerns = (plan: Plan): number =>
  plan.unmetNeeds.length + plan.neighbors.filter((e) => toneOf(e.affinity) === 'bad').length;

/** Sans aucune information, rien ne départage les plans. */
export const areAlike = (plans: readonly Plan[]): boolean =>
  plans.length > 0 && plans.every((p) => p.score === 0 && p.neighbors.every((e) => e.reasons.length === 0));
