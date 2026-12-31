import * as actions from '../../state/actions.ts';
import { useStore } from '../../state/cell.ts';
import { app } from '../../state/instance.ts';
import { layoutSlots, seatIds, type AppState } from '../../state/model.ts';
import { ofName, shorten } from '../../text.ts';
import { Button, Check, Choice, Panel, PanelSection } from '../kit/index.ts';
import { act, focusSoon, PLAN } from './act.ts';
import { displayName } from './words.ts';

/** « Place 9, Table 2 ». Le nom de la table n'aide que s'il y en a plusieurs. */
export function seatText(state: AppState, seat: number): string {
  const { layout } = state;
  const table = layout && layout.tables.length > 1 ? layout.tables.find((t) => t.id === layoutSlots(layout)[seat]?.table) : undefined;
  return [`Place ${seat + 1}`, table && (table.name.trim() || 'table sans nom')].filter(Boolean).join(', ');
}

export function SeatInspector({ slot, onClose }: { slot: string; onClose: () => void }) {
  const state = useStore(app.store);
  const { plan } = useStore(app.solving);
  const seat = seatIds(state).indexOf(slot);
  if (seat < 0) return null;
  const nameOf = (id: string) => displayName(state.guests.find((g) => g.id === id));
  const reserved = state.locks.find((l) => l.seat === seat)?.guest;
  const seated = plan?.seats[seat] ?? undefined;
  const free = plan !== undefined && seated === undefined && reserved === undefined;
  const mark = (key: 'accessibleSeats' | 'kitchenSeats') => (on: boolean) => { act('Décrire une place', actions.markSeat(key, seat, on)); };
  return (
    <Panel title={free ? 'Place libre' : `Place ${seat + 1}`} onClose={onClose}
      subtitle={free ? seatText(state, seat) : reserved ? `Réservée à ${nameOf(reserved)}` : seated ? `Occupée par ${nameOf(seated)}` : undefined}>
      <PanelSection>
        <Choice label="Réservée à" inline value={reserved} empty="Personne" options={state.guests.map((g) => [g.id, displayName(g)] as const)}
          onChange={(guest) => { act(guest ? 'Réserver une place' : 'Libérer une place', actions.setLock(seat, guest)); }} />
        <div class="checks">
        <Check label="Facile d'accès" checked={state.accessibleSeats.includes(seat)} onChange={mark('accessibleSeats')} />
        <Check label="Près de la cuisine" checked={state.kitchenSeats.includes(seat)} onChange={mark('kitchenSeats')} />
        </div>
      </PanelSection>
      {(state.layout || seated) && (
        <PanelSection>
          <div class="seat-end">
            {seated && <Button onClick={() => app.selection.select({ kind: 'guest', id: seated })}>Fiche {ofName(shorten(nameOf(seated), 24))}</Button>}
            {state.layout && (
              <Button variant="quiet" danger onClick={() => {
                const step = act('Retirer une place', actions.toggleSlot(slot), { undo: `Place ${seat + 1} retirée.` });
                if (!step.refused) focusSoon(PLAN);
              }}>Retirer cette place</Button>
            )}
          </div>
        </PanelSection>
      )}
    </Panel>
  );
}
