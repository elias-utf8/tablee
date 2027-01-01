import dinner from '../../docs/exemple.json';
import type { AppState } from '../state/model.ts';

/** Repas fictif pour découvrir l'application, aussi montré dans le README. */
export const exampleState = (): AppState => structuredClone(dinner) as AppState;
