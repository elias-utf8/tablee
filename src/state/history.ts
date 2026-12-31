/** Historique immuable. `present` est l'état affiché. */
export interface History<T> {
  past: readonly { state: T; label: string }[];
  present: T;
  future: readonly { state: T; label: string }[];
  /** Clé et heure de la dernière étape, pour y joindre la suivante. */
  open?: { mergeKey: string; at: number };
}

export const HISTORY_LIMIT = 100;
/** Deux modifications de même clé séparées de moins de ce délai ne font qu'une étape. */
export const MERGE_MS = 1500;

export const createHistory = <T>(present: T): History<T> => ({ past: [], present, future: [] });

/** Ajoute une étape. `label` dit ce qui a été fait, par exemple « Retirer Zoé ». */
export function push<T>(h: History<T>, next: T, label: string, mergeKey?: string, now = Date.now()): History<T> {
  const merged = mergeKey !== undefined && h.open?.mergeKey === mergeKey && now - h.open.at < MERGE_MS && h.past.length > 0;
  return {
    past: merged ? h.past : [...h.past, { state: h.present, label }].slice(-HISTORY_LIMIT),
    present: next,
    future: [],
    ...(mergeKey !== undefined && { open: { mergeKey, at: now } }),
  };
}

export function undo<T>(h: History<T>): History<T> {
  const step = h.past.at(-1);
  if (!step) return h;
  return { past: h.past.slice(0, -1), present: step.state, future: [{ state: h.present, label: step.label }, ...h.future] };
}

export function redo<T>(h: History<T>): History<T> {
  const [step, ...future] = h.future;
  if (!step) return h;
  return { past: [...h.past, { state: h.present, label: step.label }], present: step.state, future };
}
