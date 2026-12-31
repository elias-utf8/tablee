import type { Problem } from '../types.ts';
import type { WorkerReply } from '../worker.ts';

/** `crashed` : le calcul n'a pas démarré ou s'est arrêté sans répondre. */
export type SolverReply = WorkerReply | { crashed: true };
/** Lance un calcul et renvoie la fonction qui l'abandonne. Répond au plus une fois. */
export type Solver = (problem: Problem, onReply: (reply: SolverReply) => void) => () => void;

/** Calcule hors de la page, dans un fil par calcul. */
export const solveInWorker: Solver = (problem, onReply) => {
  let worker: Worker | undefined;
  let done = false;
  const finish = (reply: SolverReply) => {
    if (done) return;
    done = true;
    worker?.terminate();
    onReply(reply);
  };
  const crash = () => finish({ crashed: true });
  try {
    worker = new Worker(new URL('../worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<WorkerReply>) => finish(event.data);
    // Par exemple un fichier remplacé par une mise à jour du site.
    worker.onerror = crash;
    worker.onmessageerror = crash;
    worker.postMessage(problem);
  } catch {
    // Répondre après le retour de cette fonction, comme dans les autres cas.
    queueMicrotask(crash);
  }
  return () => { done = true; worker?.terminate(); };
};
