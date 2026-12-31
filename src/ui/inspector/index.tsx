import { useStore } from '../../state/cell.ts';
import { app } from '../../state/instance.ts';
import { GuestInspector } from './guest.tsx';
import { PairInspector } from './pair.tsx';
import { SeatInspector } from './seat.tsx';
import { TableInspector } from './table.tsx';

/**
 * Panneau de l'invité, de la place libre, de la table ou de la relation choisie dans `app.selection`.
 * Rend un `Panel` du kit. L'appelant le place (colonne ou `Sheet`), ne le monte que pour ces quatre
 * sortes, et reçoit la fermeture par `onClose`. `detail` et `criteria` ne passent pas par ici.
 */
export function Inspector({ onClose }: { onClose(): void }) {
  const chosen = useStore(app.selection);
  const several = useStore(app.store, (s) => (s.layout?.tables.length ?? 1) > 1);
  switch (chosen.kind) {
    case 'guest': return <GuestInspector key={chosen.id} id={chosen.id} onClose={onClose} />;
    case 'seat': return <SeatInspector key={chosen.slot} slot={chosen.slot} onClose={onClose} />;
    // Une table seule reste la même quand on fixe son nombre de places : garder le focus.
    case 'table': return <TableInspector key={several ? chosen.id : 'only'} id={chosen.id} onClose={onClose} />;
    case 'pair': return <PairInspector key={`${chosen.a}/${chosen.b}`} a={chosen.a} b={chosen.b} onClose={onClose} />;
    default: return null;
  }
}
