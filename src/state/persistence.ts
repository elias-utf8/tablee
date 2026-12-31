import { createCell, type Readable } from './cell.ts';
import { emptyState, type AppState } from './model.ts';
import { parseDinner } from './parse.ts';
import type { Store } from './store.ts';

/**
 * Clés du navigateur, toutes sous le même préfixe :
 * - `seat-m` : le repas, au format exporté.
 * - `seat-m:plan` : dernier plan calculé. Peut être perdu sans dommage.
 * - `seat-m:copie-1`, `-2`… : copies faites avant de remplacer des données.
 * - `seat-m:avant-liens`, `seat-m:illisible` : copies laissées par d'anciennes versions.
 * Réservé pour plusieurs repas : `seat-m:index` et `seat-m:repas:<id>`.
 */
export const KEY = 'seat-m';
const PLAN = `${KEY}:plan`;
const isOurs = (key: string) => key === KEY || key.startsWith(`${KEY}:`);

/** État durable de l'enregistrement. Tout sauf `saved` mérite un avertissement permanent. */
export type SaveStatus =
  | { kind: 'saved' }
  /** Le navigateur a refusé la dernière écriture. Nouvel essai à chaque modification. */
  | { kind: 'failed' }
  /** Rien n'est écrit, pour ne pas écraser des données illisibles ou réparées sans copie. */
  | { kind: 'blocked'; reason: 'unreadable' | 'repaired'; raw: string }
  /** Un autre onglet a enregistré autre chose. `raw` vaut `null` s'il a tout effacé. */
  | { kind: 'conflict'; raw: string | null };

export interface Loaded {
  state: AppState;
  /** Morceaux retirés ou corrigés à l'ouverture. */
  repairs: string[];
  /** Données d'origine quand elles n'ont pas été reprises telles quelles, à proposer au téléchargement. */
  raw?: string;
}

export interface Persistence {
  loaded: Loaded;
  status: Readable<SaveStatus>;
  /** Enregistre chaque modification et suit les autres onglets. Renvoie la fonction d'arrêt. */
  attach(store: Store): () => void;
  /**
   * Sort de `blocked` ou `conflict` en gardant ce que montre cet onglet. Copie d'abord
   * les données remplacées ; renvoie faux, sans rien écraser, si la copie est refusée.
   */
  overwrite(options?: { withoutBackup?: boolean }): boolean;
  /** Sort de `conflict` en reprenant la version de l'autre onglet. Peut être annulé. */
  takeOther(): boolean;
  /** Efface toutes les clés du site. « Annuler » rend le repas tant que la page reste ouverte. */
  eraseAll(): boolean;
  /** Copies de sécurité présentes dans le navigateur. */
  backups(): { key: string; raw: string }[];
  loadPlan(): unknown;
  savePlan(plan: unknown): void;
}

const EXTERNAL = "Modification d'un autre onglet";

/** `storage` absent : navigation qui interdit le stockage. `events` : la fenêtre. */
export function createPersistence(storage: Storage | undefined, events?: EventTarget): Persistence {
  const status = createCell<SaveStatus>({ kind: 'saved' });
  const setStatus = (next: SaveStatus) => {
    const now = status.get();
    if (now.kind !== next.kind || ('raw' in now && 'raw' in next && now.raw !== next.raw)) status.set(next);
  };
  const read = (key: string): string | null => {
    if (!storage) throw new Error('stockage indisponible');
    return storage.getItem(key);
  };
  const write = (key: string, value: string): boolean => {
    try {
      if (!storage) return false;
      storage.setItem(key, value);
      return true;
    } catch { return false; }
  };
  const keys = (): string[] => {
    try {
      return storage ? Array.from({ length: storage.length }, (_, i) => storage.key(i)!).filter(isOurs) : [];
    } catch { return []; }
  };
  const backup = (raw: string): boolean => {
    try {
      for (let k = 1; ; k++) {
        const key = `${KEY}:copie-${k}`;
        const existing = read(key);
        if (existing === raw) return true;
        if (existing === null) return write(key, raw);
      }
    } catch { return false; }
  };

  /** Contenu de la clé tel que cet onglet l'a lu ou écrit en dernier. */
  let known: string | null = null;
  /** État que `known` représente. */
  let saved: AppState;
  let store: Store | undefined;

  const loaded = ((): Loaded => {
    try {
      known = read(KEY);
    } catch {
      setStatus({ kind: 'failed' });
      return { state: emptyState(), repairs: [] };
    }
    if (known === null) return { state: emptyState(), repairs: [] };
    try {
      const { state, repairs } = parseDinner(known);
      if (repairs.length === 0) return { state, repairs };
      // Sans copie, le premier enregistrement ferait disparaître ce qui a été retiré.
      if (!backup(known)) setStatus({ kind: 'blocked', reason: 'repaired', raw: known });
      return { state, repairs, raw: known };
    } catch {
      setStatus({ kind: 'blocked', reason: 'unreadable', raw: known });
      return { state: emptyState(), repairs: [], raw: known };
    }
  })();
  saved = loaded.state;

  const commit = (state: AppState): void => {
    const json = JSON.stringify(state);
    if (json !== known && !write(KEY, json)) { setStatus({ kind: 'failed' }); return; }
    known = json;
    saved = state;
    setStatus({ kind: 'saved' });
  };
  const save = (): void => {
    if (!store) return;
    const state = store.get();
    const { kind } = status.get();
    if (state === saved || kind === 'blocked' || kind === 'conflict') return;
    try {
      const current = read(KEY);
      // Un autre onglet a écrit entre-temps : ne jamais l'écraser en silence.
      if (current !== known) { setStatus({ kind: 'conflict', raw: current }); return; }
    } catch { setStatus({ kind: 'failed' }); return; }
    commit(state);
  };
  /** Reprend un contenu extérieur sans le réécrire. */
  const adopt = (raw: string | null): boolean => {
    let state: AppState;
    try {
      const parsed = raw === null ? { state: emptyState(), repairs: [] } : parseDinner(raw);
      if (parsed.repairs.length > 0) return false;
      state = parsed.state;
    } catch { return false; }
    known = raw;
    // Bloquer l'enregistrement pendant le remplacement.
    const target = store;
    store = undefined;
    target?.replace(EXTERNAL, state, 'external');
    store = target;
    if (target) saved = target.get();
    setStatus({ kind: 'saved' });
    return true;
  };

  const onStorage = (event: Event) => {
    const { key } = event as StorageEvent;
    // `null` : tout le stockage du site a été vidé.
    if (!store || (key !== null && key !== KEY)) return;
    let current: string | null;
    try { current = read(KEY); } catch { return; }
    if (current === known) return;
    if (store.get() !== saved || !adopt(current)) setStatus({ kind: 'conflict', raw: current });
  };

  return {
    loaded,
    status,
    attach(target) {
      store = target;
      const stop = target.subscribe(save);
      events?.addEventListener('storage', onStorage);
      return () => { stop(); events?.removeEventListener('storage', onStorage); store = undefined; };
    },
    overwrite({ withoutBackup = false } = {}) {
      if (!store) return false;
      try {
        const current = read(KEY);
        if (current !== null && !withoutBackup && !backup(current)) return false;
        known = current;
      } catch { return false; }
      commit(store.get());
      return status.get().kind === 'saved';
    },
    takeOther() {
      try { return adopt(read(KEY)); } catch { return false; }
    },
    eraseAll() {
      try {
        if (!storage) return false;
        for (const key of keys()) storage.removeItem(key);
      } catch { return false; }
      known = null;
      const target = store;
      store = undefined;
      target?.replace('Tout effacer', emptyState());
      store = target;
      if (target) saved = target.get();
      setStatus({ kind: 'saved' });
      return true;
    },
    backups: () => keys().filter((key) => key !== KEY && key !== PLAN)
      .flatMap((key) => { try { return [{ key, raw: read(key)! }]; } catch { return []; } }),
    loadPlan() {
      try { return JSON.parse(read(PLAN) ?? 'null') as unknown; } catch { return null; }
    },
    savePlan(plan) { if (status.get().kind === 'saved') write(PLAN, JSON.stringify(plan)); },
  };
}
