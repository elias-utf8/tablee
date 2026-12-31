/**
 * Page de développement des panneaux : `npm run dev`, puis `/panels.html`. Absente du site construit.
 * `?cas=vide|exemple|cent|longs|sans-relation|tables` remplace le repas. `&theme=dark`, `&sans-plan`.
 */
import '../../styles/index.css';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { useStore } from '../../state/cell.ts';
import { pairEntries } from '../../state/derived.ts';
import { app } from '../../state/instance.ts';
import { AUTO_TABLE, emptyState, seatIds, tableSpec, type AppState } from '../../state/model.ts';
import { selectedSeat } from '../../state/selection.ts';
import * as actions from '../../state/actions.ts';
import { exampleState } from '../example.ts';
import { GuestsPanel } from '../guests/index.tsx';
import { applyTheme, Button, Sheet, TabPanel, Tabs, toast, Toaster } from '../kit/index.ts';
import { PlanView } from '../plan/index.ts';
import { RelationsPanel } from '../relations/index.tsx';
import { Inspector } from './index.tsx';
import { usePhone } from './parts.tsx';

const { store, solving, selection, notices } = app;
const params = new URLSearchParams(location.search);

/** Cent personnes inventées, en familles de cinq : deux parents, trois enfants. */
function crowd(): AppState {
  const first = ['Agathe', 'Basile', 'Clémence', 'Désiré', 'Éloïse', 'Fabien', 'Garance', 'Honoré', 'Iris', 'Jules'];
  const last = ['Aubrac', 'Belcourt', 'Castaing', 'Delorme', 'Estève', 'Ferrand', 'Garnier', 'Hautbois', 'Ivry', 'Jaubert'];
  const guests = Array.from({ length: 100 }, (_, i) => ({
    id: `g${i + 1}`, name: `${first[i % 10]} ${last[Math.floor(i / 5) % 10]}`, age: i % 5 < 2 ? 45 + (i % 9) : 12 + (i % 11), sex: i % 2 ? 'H' : 'F',
  }));
  const pairs = guests.flatMap((g, i): AppState['pairs'] => (i % 5 === 0 ? [
    { a: g.id, b: guests[i + 1]!.id, type: 'romantic', role: 'spouse', closeness: 1, quality: 0.5 },
    ...[2, 3, 4].map((k) => ({ a: g.id, b: guests[i + k]!.id, type: 'family' as const, role: 'parent' as const, closeness: 0.75, quality: 0.5 })),
  ] : []));
  return { ...emptyState(), guests, pairs };
}
function meal(name: string): AppState {
  const example = exampleState();
  if (name === 'vide') return emptyState();
  if (name === 'cent') return crowd();
  if (name === 'sans-relation') return { ...example, pairs: [] };
  if (name === 'longs') {
    const long = ['Marie-Clémentine de la Rochefoucauld-Montmorency', 'Wolfgangamadeusmaximilienbartholomeus', 'Jean-Baptiste-Emmanuel Vandenbroucke-Deschamps'];
    return { ...example, guests: example.guests.map((g, i) => ({ ...g, name: long[i] ?? g.name })) };
  }
  if (name === 'tables') return actions.addTable('round')(example).state;
  return example;
}

function Dev() {
  const state = useStore(store);
  const { plan, provisional, phase } = useStore(solving);
  const chosen = useStore(selection);
  const phone = usePhone();
  const [tab, setTab] = useState<'guests' | 'relations'>('guests');
  const [covered, setCovered] = useState(0);
  const messages = useStore(notices);
  const latest = messages.at(-1);
  useEffect(() => {
    if (latest) toast({ text: latest.text, ...(latest.action && { action: { label: latest.action.label, onSelect: latest.action.run } }) });
  }, [latest?.id]);

  const seat = chosen.kind === 'guest' ? plan?.seats.indexOf(chosen.id) : selectedSeat(state, chosen);
  const plans = (
    <PlanView spec={tableSpec(state)} plan={plan} names={new Map(state.guests.map((g) => [g.id, g.name]))} locks={state.locks}
      selectedSeat={seat === -1 ? undefined : seat} selectedTable={chosen.kind === 'table' ? chosen.id : undefined}
      busy={phase === 'running'} compact={phone} insets={{ bottom: covered }}
      onSelectSeat={(s) => {
        if (s === undefined) { selection.clear(); return; }
        const guest = plan?.seats[s];
        selection.select(guest ? { kind: 'guest', id: guest } : { kind: 'seat', slot: seatIds(state)[s]! });
      }}
      onSelectTable={(id) => (id ? selection.select({ kind: 'table', id }) : selection.clear())}
      onRestoreSeat={(slot) => { store.dispatch('Remettre une place', actions.toggleSlot(slot)); }} />
  );
  const lists = (
    <div class="dev-lists">
      <Tabs name="listes" label="Listes" value={tab} onChange={setTab}
        tabs={[{ id: 'guests', label: 'Invités', count: state.guests.length }, { id: 'relations', label: 'Relations', count: pairEntries(state).length }]} />
      <TabPanel name="listes" tab={tab}>{tab === 'guests' ? <GuestsPanel /> : <RelationsPanel />}</TabPanel>
    </div>
  );
  const open = chosen.kind !== 'none' && chosen.kind !== 'detail' && chosen.kind !== 'criteria';
  const close = () => selection.clear();
  return (
    <>
      <div class={`dev${phone ? ' phone' : ''}`} data-ready={plan && !provisional && phase === 'idle' ? '' : undefined}>
        {lists}
        <div class="dev-plan">
          {plans}
          <Button onClick={() => selection.select({ kind: 'table', id: state.layout?.tables[0]!.id ?? AUTO_TABLE })}>La table</Button>
        </div>
        {open && !phone && <aside class="dev-inspector"><Inspector onClose={close} /></aside>}
        {open && phone && <Sheet label="Détails" onClose={close} onResize={setCovered}><Inspector onClose={close} /></Sheet>}
      </div>
      <Toaster />
    </>
  );
}

const style = document.createElement('style');
style.textContent = `
  .dev { display: grid; grid-template-columns: 264px minmax(0, 1fr) auto; height: 100dvh; }
  .dev-lists { display: flex; flex-direction: column; min-height: 0; background: var(--surface); border-right: 1px solid var(--line); }
  .dev-lists .tab-panel { flex: 1; min-height: 0; }
  .dev-plan { position: relative; min-width: 0; min-height: 0; }
  .dev-plan > .btn { position: absolute; left: 16px; top: 16px; }
  .dev-inspector { width: 336px; overflow: auto; background: var(--surface); border-left: 1px solid var(--line); }
  .dev.phone { grid-template: 45dvh minmax(0, 1fr) / minmax(0, 1fr); }
  .dev.phone .dev-plan { order: -1; }
`;
document.head.append(style);
applyTheme(params.get('theme') === 'dark' ? 'dark' : params.get('theme') === 'light' ? 'light' : 'system');
if (params.has('sans-plan')) solving.setAuto(false);
const cas = params.get('cas');
if (cas) store.replace('Repas de test', meal(cas));
Object.assign(window, { app });
render(<Dev />, document.getElementById('panels')!);
