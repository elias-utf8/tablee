import { useState } from 'preact/hooks';
import * as actions from '../../state/actions.ts';
import { useStore } from '../../state/cell.ts';
import { pairEntries } from '../../state/derived.ts';
import { app } from '../../state/instance.ts';
import { pairKey, seatIds, type AppState, type GuestEntry } from '../../state/model.ts';
import { shorten, signed } from '../../text.ts';
import type { NeighborExplanation } from '../../types.ts';
import {
  Button, Check, Choice, Icon, ListInput, ListRow, Menu, Message, NumberInput, Panel, PanelSection, Tag, TextInput,
} from '../kit/index.ts';
import { toneOf } from '../plan/index.ts';
import { act, focusSoon, removeGuest } from './act.ts';
import { byId, Fold } from './parts.tsx';
import { PersonPicker } from './picker.tsx';
import { seatText } from './seat.tsx';
import {
  affinityWord, CLASSES, detailsSummary, displayName, explain, INTENSITIES, NEEDS, needsSummary, pairSummary, SEXES, SIDES, TABLE_END, tempers, unmetText,
} from './words.ts';

const NONE: readonly string[] = [];
const FEW = 6;

/** Crée la relation si besoin, puis l'ouvre avec le choix du lien prêt. */
export function openPair(a: string, b: string): void {
  if (!pairEntries(app.store.get()).some((e) => pairKey(e.pair) === pairKey({ a, b }))) {
    act('Ajouter une relation', actions.patchPair({ a, b }));
  }
  app.selection.select({ kind: 'pair', a, b });
  focusSoon('select[data-link]');
}

function Neighbours({ guest, state }: { guest: GuestEntry; state: AppState }) {
  const { plan, provisional, result, phase } = useStore(app.solving);
  if (!plan || provisional) {
    const text = phase !== 'idle' ? 'Calcul en cours…'
      : result && result.status !== 'ok' ? "Aucun plan ne respecte toutes les règles pour l'instant."
        : 'Les voisins apparaîtront avec le prochain plan.';
    return <PanelSection title="Voisins"><p class="small muted">{text}</p></PanelSection>;
  }
  const people = byId(state.guests);
  const neighbours = plan.neighbors.filter((n) => n.a === guest.id || n.b === guest.id);
  const across = (plan.across ?? []).filter((n) => n.a === guest.id || n.b === guest.id);
  const unmet = plan.unmetNeeds.filter((u) => u.guest === guest.id);
  const row = (n: NeighborExplanation, note: string) => {
    const other = people.get(n.a === guest.id ? n.b : n.a);
    return other && (
      <li key={other.id}>
        <button type="button" class="row neighbour" onClick={() => app.selection.select({ kind: 'pair', a: n.a, b: n.b })}>
          <span class="neighbour-name">{displayName(other)}</span>
          <span class={`value ${toneOf(n.affinity)}`}>{affinityWord(n.affinity)} <span class="score">{signed(n.affinity)}</span></span>
          <span class="neighbour-why">{note}</span>
        </button>
      </li>
    );
  };
  return (
    <PanelSection title="Voisins">
      {neighbours.length === 0 && <p class="small muted">{plan.seats.includes(guest.id) ? 'Personne à côté dans ce plan.' : 'Pas encore à table dans ce plan.'}</p>}
      <ul class="neighbours">{neighbours.map((n) => row(n, explain(n, people.get(n.a)!, people.get(n.b)!)))}</ul>
      {across.length > 0 && (
        <>
          <h4 class="neighbours-more">En face et en diagonale</h4>
          <ul class="neighbours">{across.map((n) => row(n, `Compte à ${Math.round(n.weight * 100)} %`))}</ul>
        </>
      )}
      {unmet.map((u) => <Message key={u.need}>{unmetText(u, guest)}</Message>)}
    </PanelSection>
  );
}

function Relations({ guest, state }: { guest: GuestEntry; state: AppState }) {
  const [all, setAll] = useState(false);
  const people = byId(state.guests);
  const entries = pairEntries(state).filter((e) => e.pair.a === guest.id || e.pair.b === guest.id);
  const known = new Set(entries.flatMap((e) => [e.pair.a, e.pair.b]));
  known.add(guest.id);
  const shown = all || entries.length <= FEW + 1 ? entries : entries.slice(0, FEW);
  return (
    <PanelSection title="Relations">
      {entries.length > 0 && (
        <ul class="inspector-list">
          {shown.map(({ pair, stored }) => {
            const other = people.get(pair.a === guest.id ? pair.b : pair.a)!;
            return (
              <li key={other.id}>
                <ListRow title={displayName(other)} meta={pairSummary(pair, other, guest)}
                  icon={!stored && <Tag>automatique</Tag>} onSelect={() => app.selection.select({ kind: 'pair', a: pair.a, b: pair.b })} />
              </li>
            );
          })}
        </ul>
      )}
      {shown.length < entries.length && (
        <Button variant="quiet" onClick={() => setAll(true)}>Afficher les {entries.length - shown.length} autres</Button>
      )}
      {state.guests.length > known.size
        ? <PersonPicker label={`Ajouter une relation avec ${displayName(guest)}`} placeholder="Ajouter une relation avec…"
          people={state.guests.filter((g) => !known.has(g.id))} onPick={(id) => openPair(guest.id, id)} />
        : state.guests.length < 2 && <p class="small muted">Ajoutez un autre invité pour décrire leur relation.</p>}
    </PanelSection>
  );
}

export function GuestInspector({ id, onClose }: { id: string; onClose: () => void }) {
  const state = useStore(app.store);
  const { plan } = useStore(app.solving);
  const g = state.guests.find((x) => x.id === id);
  if (!g) return null;
  const name = displayName(g);
  const change = (label: string, patch: Partial<Omit<GuestEntry, 'id'>>, merge?: string) =>
    act(label, actions.patchGuest(id, patch), merge ? { merge: `guest:${id}:${merge}` } : {});

  const lock = state.locks.find((l) => l.guest === id);
  const inPlan = plan?.seats.indexOf(id) ?? -1;
  const seat = lock?.seat ?? (inPlan >= 0 ? inPlan : undefined);
  const tables = state.layout?.tables ?? [];
  const setNeed = (need: NonNullable<GuestEntry['needs']>[number], on: boolean): GuestEntry['needs'] => {
    const others = (g.needs ?? []).filter((n) => n !== need);
    const next = on ? [...others, need] : others;
    return next.length > 0 ? next : undefined;
  };
  return (
    <Panel title={name} onClose={onClose}
      subtitle={seat === undefined ? 'Pas encore à table' : seatText(state, seat)}
      actions={(
        <Menu variant="quiet" icon="more" label="Autres actions" align="end" items={[
          ...(seat === undefined ? [] : [{
            label: 'Régler cette place', hint: 'Accès, cuisine, réservation', icon: 'sliders' as const,
            onSelect: () => { app.selection.select({ kind: 'seat', slot: seatIds(app.store.get())[seat]! }); focusSoon('.panel h2'); },
          }, null]),
          { label: `Retirer ${shorten(name, 24)}`, icon: 'trash', danger: true, onSelect: () => removeGuest(id) },
        ]} />
      )}>
      {seat !== undefined && (
        <div class="keep">
          <Button wide aria-pressed={lock !== undefined}
            onClick={() => { act(lock ? 'Libérer une place' : 'Réserver une place', actions.setLock(seat, lock ? undefined : id)); }}>
            <Icon name={lock ? 'unlock' : 'lock'} {...(lock && { tone: 'brass' as const })} />
            {lock ? 'Libérer cette place' : 'Garder à cette place'}
          </Button>
        </div>
      )}
      <Neighbours guest={g} state={state} />
      <PanelSection title="Profil">
        <TextInput label="Nom" inline value={g.name} onChange={(value) => change('Renommer un invité', { name: value }, 'name')} />
        <NumberInput label="Âge" inline min={0} max={150} value={g.age} onChange={(age) => change('Changer un âge', { age }, 'age')} />
        <Choice label="Tempérament" inline value={g.extraversion} options={tempers(g.sex)} empty="Non renseigné"
          onChange={(extraversion) => change('Changer un tempérament', { extraversion })} />
        <ListInput label="Intérêts" inline value={g.interests ?? NONE} placeholder="cuisine, vélo, cinéma"
          onChange={(interests) => change("Changer des centres d'intérêt", { interests: interests.length ? interests : undefined }, 'interests')} />
        <Choice label="Bout de table" inline options={TABLE_END} empty="Indifférent"
          value={g.notAtEnd ? 'never' : g.needs?.includes('tableEnd') ? 'prefer' : undefined}
          onChange={(end) => change('Changer le bout de table', { notAtEnd: end === 'never' || undefined, needs: setNeed('tableEnd', end === 'prefer') })} />
        {tables.length > 1 && (
          <Choice label="Table" inline value={g.table} options={tables.map((t) => [t.id, t.name.trim() || 'Table sans nom'] as const)}
            empty="N'importe laquelle" onChange={(table) => change('Imposer une table', { table })} />
        )}
      </PanelSection>
      <Fold name="guest-needs" title="Besoins pratiques" summary={needsSummary(g)}>
        <div class="checks">
          {NEEDS.map(([need, label]) => (
            <Check key={need} label={label} checked={g.needs?.includes(need) ?? false}
              onChange={(on) => change('Changer un besoin', { needs: setNeed(need, on) })} />
          ))}
        </div>
      </Fold>
      <Fold name="guest-details" title="Autres détails" summary={detailsSummary(g)}>
        <Choice label="Sexe" inline value={g.sex} options={SEXES} empty="Non renseigné" onChange={(sex) => change('Changer un sexe', { sex })} />
        <TextInput label="Métier ou études" inline value={g.occupation ?? ''} placeholder="santé"
          onChange={(occupation) => change('Changer un métier', { occupation: occupation || undefined }, 'occupation')} />
        <ListInput label="Langues" inline value={g.languages ?? NONE} placeholder="français, anglais"
          onChange={(languages) => change('Changer des langues', { languages: languages.length ? languages : undefined }, 'languages')} />
        <Choice label="Milieu social" inline value={g.socialClass} options={CLASSES} empty="Non renseigné"
          onChange={(socialClass) => change('Changer un milieu social', { socialClass })} />
        <Choice label="Bord politique" inline value={g.politics?.side} options={SIDES} empty="Non renseigné"
          onChange={(side) => change('Changer un bord politique', { politics: side && { side, intensity: g.politics?.intensity ?? 0.5 } })} />
        {g.politics && (
          <Choice label="Engagement" inline value={g.politics.intensity} options={INTENSITIES}
            onChange={(intensity = 0.5) => change('Changer un engagement', { politics: { side: g.politics!.side, intensity } })} />
        )}
      </Fold>
      <Relations guest={g} state={state} />
    </Panel>
  );
}
