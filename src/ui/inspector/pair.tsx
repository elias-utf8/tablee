import { useState } from 'preact/hooks';
import * as actions from '../../state/actions.ts';
import { useStore } from '../../state/cell.ts';
import { pairEntries } from '../../state/derived.ts';
import { app } from '../../state/instance.ts';
import { samePair, type GuestEntry, type Pair } from '../../state/model.ts';
import { inverseRole } from '../../kin.ts';
import { ofName, shorten, signed } from '../../text.ts';
import { Button, Check, Choice, Field, Menu, Message, Panel, PanelSection, Segmented, TextInput, type MenuItem } from '../kit/index.ts';
import { act, focusSoon, PLAN } from './act.ts';
import { Fold } from './parts.tsx';
import {
  affinityWord, CLOSENESS, conflictSummary, CONFLICTS, displayName, linkKey, linkOptions, linkPatch, QUALITIES, qualityPatch, reversedBy, SEXES,
} from './words.ts';

const RULES = [['', 'Libre'], ['together', 'Côte à côte'], ['apart', 'Jamais côte à côte']] as const;
export const pairRow = (a: string, b: string) => `[data-pair="${CSS.escape([a, b].sort().join('/'))}"] .row`;

/** Supprime une relation saisie. Le focus passe à la ligne suivante si elle est à l'écran. */
export function removePair(pair: Pair, a: GuestEntry, b: GuestEntry, derived: boolean): void {
  const names = `${displayName(a)} et ${displayName(b)}`;
  const entries = pairEntries(app.store.get());
  const at = entries.findIndex((e) => samePair(e.pair, pair));
  const next = derived ? entries[at] : entries[at + 1] ?? entries[at - 1];
  act(derived ? 'Annuler les modifications de la relation' : 'Supprimer la relation', actions.removePair(pair.a, pair.b), {
    undo: derived ? `${names} : relation automatique rétablie.` : `Relation entre ${names} supprimée.`,
  });
  if (!derived) app.selection.clear();
  if (!derived) focusSoon(...(next ? [pairRow(next.pair.a, next.pair.b)] : []), PLAN, '.relations-add input');
}

export function PairInspector({ a: idA, b: idB, onClose }: { a: string; b: string; onClose: () => void }) {
  const state = useStore(app.store);
  const { plan, provisional } = useStore(app.solving);
  const entry = pairEntries(state).find((e) => samePair(e.pair, { a: idA, b: idB }));
  const pair: Pair = entry?.pair ?? { a: idA, b: idB };
  const [a, b] = [pair.a, pair.b].map((id) => state.guests.find((g) => g.id === id));
  // Ceux dont le sexe manquait à l'ouverture : le champ reste en place une fois rempli.
  const [unknown] = useState(() => [a, b].flatMap((g) => (g && !g.sex ? [g.id] : [])));
  if (!a || !b) return null;
  const { stored = false, derived = false } = entry ?? {};
  /** Rien n'a été saisi : proximité et entente sont des suppositions. */
  const assumed = !stored;
  const names = [displayName(a), displayName(b)] as const;
  const change = (label: string, patch: Partial<Pair>, merge?: string) =>
    act(label, actions.patchPair(pair, patch), merge ? { merge: `pair:${pair.a}:${pair.b}:${merge}` } : {});

  const beside = plan?.neighbors.find((n) => samePair(n, pair));
  const across = plan?.across?.find((n) => samePair(n, pair));
  const reversed = reversedBy(pair, a, b);
  const options = linkOptions(a, b, pair);
  const menu: MenuItem[] = [
    ...[a, b].map((g) => ({ label: `Fiche ${ofName(shorten(displayName(g), 24))}`, icon: 'users' as const, onSelect: () => app.selection.select({ kind: 'guest', id: g.id }) })),
    ...(stored ? [null, derived
      ? { label: 'Revenir à la relation automatique', icon: 'undo' as const, onSelect: () => removePair(pair, a, b, true) }
      : { label: 'Supprimer cette relation', icon: 'trash' as const, danger: true, onSelect: () => removePair(pair, a, b, false) }] : []),
  ];
  return (
    <Panel title={`${names[0]} et ${names[1]}`} onClose={onClose}
      subtitle={!plan || provisional ? undefined : beside ? `Côte à côte dans ce plan : ${affinityWord(beside.affinity).toLowerCase()} (${signed(beside.affinity)})`
        : across ? `En face ou en diagonale dans ce plan : ${affinityWord(across.affinity).toLowerCase()} (${signed(across.affinity)}), compte à ${Math.round(across.weight * 100)} %` : 'Pas côte à côte dans ce plan'}
      actions={<Menu variant="quiet" icon="more" label="Autres actions" align="end" items={menu} />}>
      <PanelSection title="Leur lien">
        {derived && (
          <p class="small muted">
            {stored ? 'Lien trouvé automatiquement, avec vos modifications.'
              : 'Relation automatique, trouvée d\'après les liens de famille. L\'entente est supposée : changez ce qui ne convient pas.'}
          </p>
        )}
        <Field label={`${names[0]} est`}>
          {(ids) => (
            <span class="select">
              <select {...ids} data-link value={linkKey(pair)} onChange={(e) => {
                const key = e.currentTarget.value;
                const link = options.flatMap((g) => g.options).find((o) => o.key === key)?.link;
                change('Changer un lien', linkPatch(pair, link, assumed));
              }}>
                <option value="">Choisir un lien</option>
                {options.map(({ group, options: links }) => (
                  <optgroup key={group} label={group}>
                    {links.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                  </optgroup>
                ))}
              </select>
            </span>
          )}
        </Field>
        {pair.role && [a, b].filter((g) => unknown.includes(g.id)).map((g, i) => (
          <Choice key={g.id} label={`Sexe ${ofName(displayName(g))}`} inline value={g.sex} options={SEXES} empty="Non renseigné"
            help={i === 0 ? 'Pour écrire « mari » ou « femme », « père » ou « mère ».' : undefined}
            onChange={(sex) => act('Changer un sexe', actions.patchGuest(g.id, { sex }))} />
        ))}
        {reversed && (
          <Message tone="bad" action={(
            <Button variant="quiet" onClick={() => change('Inverser un lien', { role: inverseRole(pair.role!) })}>Inverser</Button>
          )}>{displayName(reversed.older)} est plus jeune que {displayName(reversed.younger)} : le lien semble inversé.</Message>
        )}
        <Choice label="Entente" inline value={pair.quality ?? 0} options={QUALITIES}
          help={pair.quality && !pair.closeness ? 'Elle ne compte que si ces personnes se connaissent.' : undefined}
          onChange={(quality = 0) => change('Changer une entente', qualityPatch(pair, quality, assumed))} />
        <Choice label="Proximité" inline value={pair.closeness ?? 0} options={CLOSENESS}
          onChange={(closeness) => change('Changer une proximité', { closeness })} />
      </PanelSection>
      <PanelSection title="À table">
        <div class="rule">
          <Segmented label="Règle de placement" fill value={pair.rule ?? ''} options={RULES}
            onChange={(rule) => change('Changer une règle de placement', { rule: rule || undefined })} />
        </div>
        {pair.rule && <p class="small muted">Cette règle est respectée dans tous les plans.</p>}
      </PanelSection>
      <Fold name="pair-more" title="Conflit et précisions" summary={conflictSummary(pair)}>
        <Choice label="Conflit" inline value={pair.conflict || undefined} options={CONFLICTS} empty="Aucun"
          onChange={(conflict) => change('Changer un conflit', { conflict })} />
        <TextInput label="Précision" inline value={pair.link ?? ''} placeholder="parrain, voisins"
          onChange={(link) => change('Préciser une relation', { link: link || undefined }, 'link')} />
        <Check label="J'aimerais les rapprocher" checked={!!pair.bringTogether}
          onChange={(on) => change('Rapprocher deux invités', { bringTogether: on ? 0.5 : undefined })} />
      </Fold>
    </Panel>
  );
}
