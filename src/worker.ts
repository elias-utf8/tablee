import { solve } from './solver.ts';
import { InputError, type Problem, type SolveResult } from './types.ts';

export type WorkerReply =
  | { result: SolveResult }
  | { error: string };

self.onmessage = (event: MessageEvent<Problem>) => {
  let reply: WorkerReply;
  try {
    reply = { result: solve(event.data) };
  } catch (error) {
    if (!(error instanceof InputError)) console.error(error);
    reply = { error: error instanceof InputError ? error.message : 'Le calcul a échoué de façon inattendue.' };
  }
  self.postMessage(reply);
};
