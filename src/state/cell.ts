import { useEffect, useReducer, useRef } from 'preact/hooks';

/** Une valeur qu'on peut lire et surveiller. Tous les modules d'état en exposent une. */
export interface Readable<T> {
  get(): T;
  /** Renvoie la fonction qui arrête la surveillance. */
  subscribe(listener: () => void): () => void;
}

export interface Cell<T> extends Readable<T> { set(value: T): void }

export function createCell<T>(initial: T): Cell<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      if (Object.is(next, value)) return;
      value = next;
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

/** Lit une valeur dans un composant, qui n'est redessiné que si la partie choisie change. */
export function useStore<T>(source: Readable<T>): T;
export function useStore<T, U>(source: Readable<T>, select: (value: T) => U): U;
export function useStore<T, U>(source: Readable<T>, select?: (value: T) => U): T | U {
  const [, redraw] = useReducer((x: number) => x + 1, 0);
  const pick = select ?? ((value: T) => value);
  const latest = useRef({ pick, value: undefined as T | U });
  const value = pick(source.get());
  latest.current = { pick, value };
  useEffect(() => {
    const check = () => {
      if (!Object.is(latest.current.pick(source.get()), latest.current.value)) redraw(0);
    };
    // La valeur a pu changer entre le dessin et cet abonnement.
    check();
    return source.subscribe(check);
  }, [source]);
  return value;
}
