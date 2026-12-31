import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as actions from '../../state/actions.ts';
import { useStore } from '../../state/cell.ts';
import { seatIds, tableSpec } from '../../state/derived.ts';
import { app } from '../../state/instance.ts';
import { selectedSeat, type Selection } from '../../state/selection.ts';
import type { SolvingView } from '../../state/solving.ts';
import { Menu } from '../kit/index.ts';
import { LinkKey, PlanView } from '../plan/index.ts';
import { act } from '../solve/act.ts';
import { BlockCard, type Blocker } from '../solve/block-card.tsx';
import { Dock } from '../solve/dock.tsx';
import { TABLE_KINDS } from '../solve/tables.ts';

const { store, selection } = app;
const found = (i: number): number | undefined => (i < 0 ? undefined : i);

export function Canvas({ live, picked, blocker, phone, showAll, sheet, covered }: {
  live: SolvingView;
  picked: Selection;
  blocker: Blocker | undefined;
  phone: boolean;
  showAll: boolean;
  /** Une feuille du bas est ouverte : elle prend la place du dock. */
  sheet: boolean;
  /** Hauteur qu'elle couvre. */
  covered: number;
}) {
  const state = useStore(store);
  const spec = useMemo(() => tableSpec(state), [state]);
  const names = useMemo(() => new Map(state.guests.map((g) => [g.id, g.name])), [state.guests]);
  const { plan } = live;

  const bottom = useRef<HTMLDivElement>(null);
  const [taken, setTaken] = useState(0);
  useLayoutEffect(() => {
    const el = bottom.current!;
    const measure = () => setTaken(el.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const seat = picked.kind !== 'guest' ? selectedSeat(state, picked)
    : plan ? found(plan.seats.indexOf(picked.id)) : state.locks.find((l) => l.guest === picked.id)?.seat;
  const onSelectSeat = (i: number | undefined) => {
    if (i === undefined) { selection.clear(); return; }
    // Une place occupée se choisit par la personne qui s'y trouve.
    const guest = plan ? plan.seats[i] : state.locks.find((l) => l.seat === i)?.guest;
    const slot = seatIds(state)[i];
    if (guest) selection.select({ kind: 'guest', id: guest });
    else if (slot !== undefined) selection.select({ kind: 'seat', slot });
  };

  return (
    <main class="canvas" aria-label="Plan" data-toast-zone>
      <PlanView spec={spec} plan={plan} names={names} locks={state.locks} compact={phone} busy={live.phase === 'running'}
        dimmed={blocker === 'impossible' || blocker === 'undetermined'} showAllLinks={showAll}
        selectedSeat={seat} selectedTable={picked.kind === 'table' ? picked.id : undefined}
        insets={{ top: 52, bottom: sheet ? covered : taken }}
        onSelectSeat={onSelectSeat}
        onSelectTable={(id) => (id === undefined ? selection.clear() : selection.select({ kind: 'table', id }))}
        onMoveTable={(id, target, reach) => act('Déplacer une table', actions.moveTable(id, target, reach))}
        onRestoreSeat={(slot) => act('Remettre une place', actions.toggleSlot(slot))} />
      <div class="canvas-top">
        {phone ? <Menu icon="plus" label="Ajouter une table" items={TABLE_KINDS} /> : <Menu icon="plus" items={TABLE_KINDS}>Table</Menu>}
        {showAll && <LinkKey />}
      </div>
      <div class="canvas-bottom" ref={bottom} hidden={sheet}>
        {blocker ? <BlockCard blocker={blocker} live={live} />
          : <Dock live={live} detailOpen={picked.kind === 'detail'}
              onDetail={() => (picked.kind === 'detail' ? selection.clear() : selection.select({ kind: 'detail' }))} />}
      </div>
    </main>
  );
}
