import { createApp } from './app.ts';

/** `localStorage` peut lever une erreur à la simple lecture, selon les réglages du navigateur. */
function browserStorage(): Storage | undefined {
  try { return window.localStorage; } catch { return undefined; }
}

/** L'application ouverte dans cet onglet. Les écrans l'importent directement. */
export const app = createApp({ storage: browserStorage(), events: window });
