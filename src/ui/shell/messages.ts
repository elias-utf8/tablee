import { newLinks } from '../../state/derived.ts';
import { app } from '../../state/instance.ts';
import type { Notice } from '../../state/notices.ts';
import { dismissToast, toast } from '../kit/index.ts';

const { notices, store } = app;
/** Annonces de relations automatiques, par numéro, avec leur heure. Le calcul qui suit les effacerait aussitôt. */
const linkNotices = new Map<number, number>();
const UNREAD = 2500;

/**
 * Montre `notices` dans le message flottant du kit, qui n'en affiche qu'un. Des messages
 * arrivés ensemble sont réunis, avec le bouton du dernier qui en a un.
 */
export function startMessages(): () => void {
  let last = 0;
  let shown: Notice | undefined;
  let pending = false;
  const flush = () => {
    pending = false;
    const all = notices.get();
    const fresh = all.filter((n) => n.id > last);
    if (fresh.length > 0) {
      last = fresh.at(-1)!.id;
      const now = Date.now();
      const bad = fresh.some((n) => n.tone === 'bad');
      for (const [id, at] of linkNotices) if (bad || now - at > UNREAD) linkNotices.delete(id);
      const told = all.filter((n) => linkNotices.has(n.id) || fresh.includes(n));
      shown = told.findLast((n) => n.action);
      const action = shown?.action;
      toast({ text: told.map((n) => n.text).join(' '), ...(action && { action: { label: action.label, onSelect: action.run } }) });
    } else if (shown && !all.some((n) => n.id === shown!.id)) {
      // Son bouton n'a plus d'effet. Un message sans bouton disparaît de lui-même.
      shown = undefined;
      dismissToast();
    }
  };
  const later = () => { if (!pending) { pending = true; queueMicrotask(flush); } };
  later();
  return notices.subscribe(later);
}

/** Dit quand une relation saisie en fait apparaître d'autres. */
export function startLinkNotices(): () => void {
  let previous = store.get();
  return store.subscribe(() => {
    const [before, now] = [previous, store.get()];
    previous = now;
    // Un import ou « Annuler » ne sont pas une saisie de relation.
    if (before.pairs === now.pairs || before.guests !== now.guests || store.history.get().redo !== undefined) return;
    const added = newLinks(before, now);
    if (added <= 0) return;
    const id = notices.notify(added > 1 ? `${added} relations ajoutées automatiquement.` : '1 relation ajoutée automatiquement.');
    linkNotices.set(id, Date.now());
  });
}
