import { useState } from 'preact/hooks';
import { placeSlots, touches } from '../../layout.ts';
import * as actions from '../../state/actions.ts';
import { useStore } from '../../state/cell.ts';
import { capacity } from '../../state/derived.ts';
import { app } from '../../state/instance.ts';
import { AUTO_TABLE, LIMITS, type AppState, type TableKind } from '../../state/model.ts';
import { count } from '../../text.ts';
import type { LayoutTable } from '../../types.ts';
import { Button, Check, Menu, Message, Panel, PanelSection, Segmented, Stepper, Tag, TextInput, type MenuItem } from '../kit/index.ts';
import { act, focusSoon, PLAN } from './act.ts';
import { Labelled, usePhone } from './parts.tsx';
import { PersonPicker } from './picker.tsx';
import {
  changeTable, fixTable, followGuests, isEven, kindOf, layoutOf, removedFrom, reshape, sideCounts, tableIn, turnTable, withBothSides, withSide,
  type RectTable, type Side,
} from './table-logic.ts';
import { displayName } from './words.ts';

const KINDS = [['rect', 'Rectangle'], ['square', 'Carrée'], ['round', 'Ronde']] as const;
const ENDS = [[0, 'Aucun'], [1, 'Un seul'], [2, 'Les deux']] as const;
const WHERE: Record<Side, string> = { top: 'haut', bottom: 'bas', left: 'gauche', right: 'droit' };

/** Compteurs d'une table rectangulaire : un nombre pour les côtés, un pour chaque bout. */
function RectSeats({ id, table: t, closed, wide, auto, ends }: {
  id: string; table: RectTable; closed: string[]; /** Les côtés sont en haut et en bas. */ wide: boolean; auto: boolean; ends: AppState['ends'];
}) {
  const phone = usePhone();
  const [split, setSplit] = useState(false);
  const counts = sideCounts(t, closed);
  const total = counts.top + counts.bottom + counts.left + counts.right;
  const [first, second]: [Side, Side] = wide ? ['top', 'bottom'] : ['left', 'right'];
  const tips: [Side, Side] = wide ? ['left', 'right'] : ['top', 'bottom'];
  // Sur téléphone, le dessin peut être tourné : ne pas parler de gauche ni de haut.
  const name = (kind: 'Côté' | 'Bout', side: Side, isFirst: boolean) =>
    (phone ? `${isFirst ? 'Un' : "L'autre"} ${kind.toLowerCase()}` : `${kind} ${WHERE[side]}`);
  const one = (kind: 'Côté' | 'Bout', side: Side, isFirst: boolean) => (
    <Stepper key={side} label={name(kind, side, isFirst)} value={counts[side]} min={total - counts[side] > 0 ? 0 : 1} max={LIMITS.side}
      onChange={(n) => { act('Changer le nombre de places', changeTable(id, (x, shut) => withSide(x as RectTable, shut, side, n))); }} />
  );
  const even = isEven(counts, first);
  return (
    <>
      <div class="steppers">
        {even && !split ? (
          <Stepper key="both" label="De chaque côté" value={counts[first]} min={counts[tips[0]] + counts[tips[1]] > 0 ? 0 : 1} max={LIMITS.side}
            onChange={(n) => { act('Changer le nombre de places', changeTable(id, (x, shut) => withBothSides(x as RectTable, shut, first, n))); }} />
        ) : [one('Côté', first, true), one('Côté', second, false)]}
        {!auto && [one('Bout', tips[0], true), one('Bout', tips[1], false)]}
      </div>
      {auto && (
        <Labelled label="Bouts de table occupés">
          <Segmented label="Bouts de table occupés" fill value={ends} options={ENDS}
            onChange={(n) => { act('Changer les bouts de table', actions.setShape('rect', n)); }} />
        </Labelled>
      )}
      {!auto && even && (
        <Check label="Même nombre de chaque côté" checked={!split} onChange={(on) => setSplit(!on)} />
      )}
    </>
  );
}

export function TableInspector({ id, onClose }: { id: string; onClose: () => void }) {
  const state = useStore(app.store);
  const { tables, closed } = layoutOf(state);
  const t = tableIn(state, id);
  // La table automatique n'est jamais « carrée », même avec une place par côté.
  // Une table 2 × 2 peut être « carrée » ou rectangulaire : garder le mot choisi pendant qu'on règle les places.
  const [asked, setAsked] = useState<TableKind | undefined>(t && id !== AUTO_TABLE ? kindOf(t) : undefined);
  const [wide, setWide] = useState(t?.shape !== 'rect' || t.across >= t.down);
  if (!t) return null;
  const auto = id === AUTO_TABLE;
  const several = tables.length > 1;
  const kind: TableKind = t.shape === 'round' ? 'round' : asked === 'square' && t.across === t.down ? 'square' : asked === 'round' ? kindOf(t) : 'rect';
  const name = several ? t.name.trim() || 'Table sans nom' : t.name.trim() && t.name !== 'Table 1' ? t.name.trim() : 'Table';

  const slots = placeSlots(tables, closed).filter((s) => s.table === t.id);
  const usable = slots.filter((s) => s.status === 'open').length;
  const blocked = slots.filter((s) => s.status === 'blocked').length;
  const removed = removedFrom(t, closed);
  const glued = tables.filter((o) => o.id !== t.id && touches(o, t)).map((o) => o.name.trim() || 'une autre table');
  const { seats, missing, spare } = capacity(state);
  const assigned = auto ? [] : state.guests.filter((g) => g.table === t.id);
  const n = state.guests.length;

  const setKind = (next: TableKind) => {
    if (next === kind) return;
    setAsked(next);
    setWide(true);
    if (auto && next !== 'square') act('Changer la forme', actions.setShape(next));
    else act('Changer la forme', changeTable(id, (x, shut) => reshape(x, shut, next)));
  };
  const turn = () => {
    if (!act('Tourner la table', turnTable(id)).refused) setWide(!wide);
  };
  const remove = () => {
    act('Supprimer une table', actions.removeTable(id), { undo: `${name} supprimée.` });
    focusSoon(PLAN);
  };
  const menu: MenuItem[] = [
    ...(kind === 'square' ? [] : [{ label: t.shape === 'round' ? "Tourner d'une demi-place" : "Tourner d'un quart de tour", icon: 'rotate' as const, onSelect: turn }]),
    ...(several ? [
      { label: 'Revenir à une seule table', hint: "Ajustée au nombre d'invités", icon: 'table' as const,
        onSelect: () => { act('Revenir à une seule table', followGuests(), { undo: "Retour à une seule table, ajustée au nombre d'invités." }); focusSoon('.panel h2', PLAN); } },
      null, { label: 'Supprimer la table', icon: 'trash' as const, danger: true, onSelect: remove },
    ] : []),
  ];
  const stepper = (label: string, value: number, max: number, next: (n: number) => LayoutTable) => (
    <div class="steppers">
      <Stepper label={label} value={value} min={1} max={max}
        onChange={(v) => { act('Changer le nombre de places', changeTable(id, (x, shut) => {
          const table = next(v);
          // Une place retirée qui n'existe plus ne doit pas revenir plus tard.
          const known = new Set(placeSlots([table]).map((s) => s.id));
          return { table: { ...table, x: x.x, y: x.y }, closed: shut.filter((s) => !s.startsWith(`${x.id}:`) || known.has(s)) };
        })); }} />
    </div>
  );
  return (
    <Panel title={name} onClose={onClose}
      subtitle={[count(usable, 'place'), glued.length > 0 && `collée à ${glued.join(' et ')}`].filter(Boolean).join(', ')}
      actions={menu.length > 0 && <Menu variant="quiet" icon="more" label="Autres actions" align="end" items={menu} />}>
      <PanelSection>
        {!auto && <TextInput label="Nom" inline value={t.name} onChange={(value) => { act('Renommer une table', actions.renameTable(id, value), { merge: `table:${id}:name` }); }} />}
        <Segmented label="Forme de la table" fill value={kind} options={KINDS} onChange={setKind} />
      </PanelSection>
      <PanelSection title="Places">
        {t.shape === 'round' ? stepper('Autour de la table', t.seats, LIMITS.round, (v) => ({ ...t, seats: v }))
          : kind === 'square' ? stepper('De chaque côté', t.across, LIMITS.side, (v) => ({ ...t, across: v, down: v }))
            : <RectSeats id={id} table={t} closed={closed} wide={wide} auto={auto} ends={state.ends} />}
        {!several && (
          <Check label="Ajuster au nombre d'invités" checked={auto}
            help={auto ? 'La table grandit avec vos invités. Changer un nombre de places la fixe.' : 'La taille de la table ne change plus toute seule.'}
            onChange={(on) => { act(on ? 'Ajuster la table aux invités' : 'Fixer le nombre de places', on ? followGuests() : fixTable()); setAsked(undefined); setWide(true); }} />
        )}
        {blocked > 0 && <p class="small muted">{blocked > 1 ? `${blocked} places sont masquées` : 'Une place est masquée'} par une table voisine.</p>}
        {kind !== 'rect' && removed.length > 0 && (
          <Message action={(
            <Button variant="quiet" onClick={() => {
              act('Remettre des places', changeTable(id, (table, shut) => ({ table, closed: shut.filter((s) => !s.startsWith(`${table.id}:`)) })));
              focusSoon('.panel h2');
            }}>Remettre</Button>
          )}>{count(removed.length, 'place retirée', 'places retirées')}</Message>
        )}
        {missing > 0 ? (
          <Message tone="bad">{`${count(seats, 'place')} pour ${count(n, 'invité')} : il en manque ${missing}.`}</Message>
        ) : !auto && spare > 0 && (
          <p class="small muted">{several ? 'Toutes tables réunies, ' : ''}{count(spare, 'place restera libre', 'places resteront libres')}.</p>
        )}
      </PanelSection>
      {several && (
        <PanelSection title="Toujours à cette table">
          {assigned.length > usable && <Message tone="bad">{`${count(assigned.length, 'personne')} pour ${count(usable, 'place')}.`}</Message>}
          {assigned.length > 0 && (
            <div class="tags">
              {assigned.map((g) => (
                <Tag key={g.id} removeLabel={`Ne plus imposer cette table à ${displayName(g)}`} onRemove={() => {
                  act('Ne plus imposer une table', actions.patchGuest(g.id, { table: undefined }));
                  focusSoon('.tags .tag-remove', '.picker .input');
                }}><span class="tag-text">{displayName(g)}</span></Tag>
              ))}
            </div>
          )}
          {assigned.length < n && (
            <PersonPicker label="Placer un invité à cette table" placeholder="Ajouter un invité…"
              people={state.guests.filter((g) => g.table !== t.id)}
              onPick={(guest) => { act('Imposer une table', actions.patchGuest(guest, { table: t.id })); }} />
          )}
          <p class="small muted">Sans choix, les invités se répartissent librement.</p>
        </PanelSection>
      )}
    </Panel>
  );
}
