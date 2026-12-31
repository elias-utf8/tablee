import { createCell, type Readable } from './cell.ts';

export interface Notice {
  id: number;
  text: string;
  tone: 'info' | 'bad';
  action?: { label: string; run: () => void };
}
export interface NoticeOptions {
  tone?: Notice['tone'];
  action?: Notice['action'];
  /** Durée d'affichage en millisecondes. `null` : jusqu'à la fermeture. */
  duration?: number | null;
}
export interface Notices extends Readable<readonly Notice[]> {
  /** Ajoute un message sans remplacer les autres. Renvoie son numéro. */
  notify(text: string, options?: NoticeOptions): number;
  dismiss(id: number): void;
}

const MAX_SHOWN = 3;

/**
 * Messages passagers. Un message avec un bouton reste affiché. Ne pas y mettre
 * l'état de l'enregistrement : voir `persistence.status`.
 */
export function createNotices(): Notices {
  const cell = createCell<readonly Notice[]>([]);
  let last = 0;
  const dismiss = (id: number) => {
    if (cell.get().some((n) => n.id === id)) cell.set(cell.get().filter((n) => n.id !== id));
  };
  return {
    get: cell.get,
    subscribe: cell.subscribe,
    dismiss,
    notify(text, { tone = 'info', action, duration = action ? null : 6000 } = {}) {
      const id = ++last;
      cell.set([...cell.get(), { id, text, tone, ...(action && { action }) }].slice(-MAX_SHOWN));
      if (duration !== null) setTimeout(() => dismiss(id), duration);
      return id;
    },
  };
}
