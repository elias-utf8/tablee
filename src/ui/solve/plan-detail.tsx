import { useState } from 'preact/hooks';
import * as actions from '../../state/actions.ts';
import { useStore } from '../../state/cell.ts';
import { capacity } from '../../state/derived.ts';
import { app } from '../../state/instance.ts';
import { movedGuests } from '../../state/outcome.ts';
import type { SolvingView } from '../../state/solving.ts';
import { count, decimal, signed } from '../../text.ts';
import type { NeighborExplanation } from '../../types.ts';
import { affinityWord, explain, unmetText } from '../inspector/words.ts';
import { Button, Panel, PanelSection } from '../kit/index.ts';
import { toneOf } from '../plan/index.ts';
import { act, clearLocks } from './act.ts';
import { nameIn } from './rules.ts';
import { areAlike, concerns } from './words.ts';

const { store, selection, solving, notices } = app;

const RETRY = {
  better: 'Un meilleur plan a été trouvé.',
  same: "Pas de meilleur plan cette fois. L'actuel est conservé.",
  cancelled: undefined,
  failed: "La recherche n'a pas abouti. Le plan actuel est conservé.",
} as const;

function Pair({ entry }: { entry: NeighborExplanation }) {
  const state = useStore(store);
  const { a, b, affinity } = entry;
  const [first, second] = [a, b].map((id) => state.guests.find((g) => g.id === id));
  if (!first || !second) return null;
  return (
    <li>
      <button type="button" class="row detail-row" onClick={() => selection.select({ kind: 'pair', a, b })}>
        <span class="detail-names">{nameIn(state, a)} et {nameIn(state, b)}</span>
        <span class={`value ${toneOf(affinity)}`}>{affinityWord(affinity)} <span class="score">{signed(affinity)}</span></span>
        <span class="muted small">{explain(entry, first, second)}</span>
      </button>
    </li>
  );
}

export function PlanDetail({ live, onClose }: { live: SolvingView; onClose: () => void }) {
  const state = useStore(store);
  const [searching, setSearching] = useState(false);
  const { plan, plans, planIndex, result, stale, provisional } = live;
  if (!plan || provisional || result?.status !== 'ok') {
    return (
      <Panel title="Détail du plan" onClose={onClose}>
        <PanelSection><p class="muted">Le détail s'affiche dès qu'un plan est prêt.</p></PanelSection>
      </Panel>
    );
  }
  const alike = areAlike(plans);
  const { spare, seats } = capacity(state);
  const hard = plan.neighbors.filter((e) => toneOf(e.affinity) === 'bad');
  const frozen = plan.seats.every((id, seat) => id === null || state.locks.some((l) => l.guest === id && l.seat === seat));
  const gap = plan.score - plans[0]!.score;
  const search = async () => {
    setSearching(true);
    const text = RETRY[await solving.retry()];
    setSearching(false);
    if (text) notices.notify(text);
  };
  return (
    <Panel title={`Plan ${planIndex + 1}`} onClose={onClose} subtitle={<>
      Score {decimal(plan.score)}. {stale ? 'Calculé avant vos dernières modifications.'
        : result.optimal ? 'Tous les placements ont été comparés.' : 'Le meilleur trouvé en quelques instants.'}
    </>}>
      <PanelSection title="À surveiller">
        {concerns(plan) === 0 && !alike && <p class="muted">Rien : les besoins sont satisfaits et aucune entente n'est difficile.</p>}
        {alike && <p class="muted">Tous les plans se valent pour l'instant. Décrivez les invités ou leurs relations pour les départager.</p>}
        {concerns(plan) > 0 && (
          <ul class="detail-list">
            {plan.unmetNeeds.map((u) => {
              const guest = state.guests.find((g) => g.id === u.guest);
              return guest && <li key={`${u.guest}/${u.need}`}>
                <button type="button" class="row detail-row" onClick={() => selection.select({ kind: 'guest', id: u.guest })}>{unmetText(u, guest)}</button>
              </li>;
            })}
            {hard.map((e) => <Pair key={`${e.a}/${e.b}`} entry={e} />)}
          </ul>
        )}
      </PanelSection>
      {planIndex > 0 && !alike && (
        <PanelSection title="Par rapport au plan 1">
          <p>{count(movedGuests(plans[0]!, plan).length, 'invité change', 'invités changent')} de voisins. Score {Math.abs(gap) < 0.005 ? 'égal' : decimal(gap)}.</p>
        </PanelSection>
      )}
      <PanelSection title="Places">
        {spare > 0 && <p class="muted">{count(seats, 'place')} pour {count(state.guests.length, 'invité')} : {count(spare, 'restera libre', 'resteront libres')}.</p>}
        <div class="detail-actions">
          {frozen
            ? <Button icon="unlock" onClick={clearLocks}>Libérer toutes les places</Button>
            : <Button icon="lock" disabled={stale} onClick={() => act('Figer le plan', actions.freezePlan(plan.seats), 'Chacun gardera sa place.')}>Figer le plan</Button>}
          {(live.canRetry || searching) && !alike && !frozen && (
            <Button icon="search" busy={searching} onClick={search}>{searching ? 'Recherche en cours' : 'Chercher un meilleur plan'}</Button>
          )}
        </div>
      </PanelSection>
      <PanelSection title="Ententes entre voisins">
        {plan.neighbors.length === 0 && <p class="muted">Personne n'a de voisin direct.</p>}
        {(plan.across?.length ?? 0) > 0 && <p class="small muted">Le score compte aussi les personnes en face (70 %) et en diagonale (40 %). Choisissez un invité pour les voir.</p>}
        <ul class="detail-list">{[...plan.neighbors].sort((a, b) => a.affinity - b.affinity).map((e) => <Pair key={`${e.a}/${e.b}`} entry={e} />)}</ul>
      </PanelSection>
    </Panel>
  );
}
