import { useEffect, useRef, useState } from 'preact/hooks';
import * as actions from '../../state/actions.ts';
import { useStore } from '../../state/cell.ts';
import { pairEntries, type PairEntry } from '../../state/derived.ts';
import { app } from '../../state/instance.ts';
import { samePair } from '../../state/model.ts';
import { act } from '../inspector/act.ts';
import { openPair } from '../inspector/guest.tsx';
import { byId } from '../inspector/parts.tsx';
import { PersonPicker } from '../inspector/picker.tsx';
import { displayName, matches, pairSummary } from '../inspector/words.ts';
import { Button, Check, IconButton, ListRow, Segmented, Tag, TextInput } from '../kit/index.ts';

const MANY = 12;
/** Lignes dessinées à la fois : une grande famille compte vite des milliers de liens. */
const PAGE = 100;
type Filter = 'all' | 'stored' | 'automatic';
const FILTERS = [['all', 'Toutes'], ['stored', 'Saisies'], ['automatic', 'Automatiques']] as const;

/** Deux choix à la suite, sans bouton à valider : la relation s'ouvre dès qu'elle a ses deux personnes. */
function AddRelation() {
  const guests = useStore(app.store, (s) => s.guests);
  const [first, setFirst] = useState<string>();
  const [back, setBack] = useState(false);
  const one = guests.find((g) => g.id === first);
  const cancel = () => { setFirst(undefined); setBack(true); };
  return (
    <div class="relations-add">
      {one ? (
        <>
          <div class="relations-first">
            <span><strong>{displayName(one)}</strong> et…</span>
            <IconButton icon="close" label="Abandonner" onClick={cancel} />
          </div>
          <PersonPicker key="second" label={`Relier ${displayName(one)} à`} placeholder="Avec qui ?" openNow
            people={guests.filter((g) => g !== one)} onCancel={cancel}
            onPick={(id) => { setFirst(undefined); setBack(false); openPair(one.id, id); }} />
        </>
      ) : (
        <PersonPicker key={back ? 'again' : 'first'} label="Ajouter une relation" placeholder="Ajouter une relation pour…" people={guests} onPick={setFirst} />
      )}
    </div>
  );
}

/** Contenu de l'onglet Relations : ajout et liste. Remplit son parent et défile seul. Aucune prop : lit `app`. */
export function RelationsPanel() {
  const guests = useStore(app.store, (s) => s.guests);
  const useDerived = useStore(app.store, (s) => s.useDerived);
  const entries = useStore(app.store, pairEntries);
  const chosen = useStore(app.selection);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [limit, setLimit] = useState(PAGE);
  const list = useRef<HTMLUListElement>(null);
  const people = byId(guests);
  const long = entries.length > MANY;
  const automatic = entries.filter((e) => !e.stored).length;

  const summary = ({ pair }: PairEntry) => pairSummary(pair, people.get(pair.a)!, people.get(pair.b)!);
  const names = ({ pair }: PairEntry) => `${displayName(people.get(pair.a))} et ${displayName(people.get(pair.b))}`;
  const wanted = (e: PairEntry) => !long || ((filter === 'all' || (filter === 'stored') === e.stored)
    && (!search.trim() || matches(`${names(e)} ${summary(e)}`, search)));
  const found = [...entries.filter((e) => e.stored), ...entries.filter((e) => !e.stored)].filter(wanted);
  const isChosen = (e: PairEntry) => chosen.kind === 'pair' && samePair(e.pair, chosen);
  const shown = found.slice(0, Math.max(limit, 1 + found.findIndex(isChosen)));
  const chosenKey = chosen.kind === 'pair' ? `${chosen.a}/${chosen.b}` : '';
  useEffect(() => { list.current?.querySelector('[data-selected]')?.scrollIntoView({ block: 'nearest' }); }, [chosenKey]);

  if (guests.length < 2) return <div class="relations"><p class="list-note">Ajoutez au moins deux invités pour décrire leur relation.</p></div>;
  return (
    <div class="relations">
      <AddRelation />
      {long && (
        <div class="list-search">
          <TextInput label="Chercher une relation" hideLabel placeholder="Chercher un nom ou un lien" value={search}
            onChange={(text) => { setSearch(text); setLimit(PAGE); }}
            end={search && <IconButton icon="close" label="Effacer la recherche" onClick={() => setSearch('')} />} />
          {automatic > 0 && automatic < entries.length && (
            <Segmented label="Relations à montrer" fill value={filter} options={FILTERS} onChange={(f) => { setFilter(f); setLimit(PAGE); }} />
          )}
        </div>
      )}
      <div class="list-scroll">
        {entries.length === 0 && <p class="list-note">Décrivez seulement les relations qui comptent. Les liens de famille qui en découlent s'ajoutent tout seuls.</p>}
        {entries.length > 0 && found.length === 0 && <p class="list-note">Aucune relation ne correspond à cette recherche.</p>}
        <ul ref={list} aria-label="Relations" onKeyDown={(e) => {
          const rows = [...list.current!.querySelectorAll<HTMLElement>('.row')];
          const at = rows.indexOf(document.activeElement as HTMLElement);
          const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[e.key];
          if (at < 0 || to === undefined) return;
          e.preventDefault();
          rows[Math.max(0, Math.min(rows.length - 1, to))]!.focus();
        }}>
          {shown.map((e) => {
            const key = [e.pair.a, e.pair.b].sort().join('/');
            return (
              <li key={key} data-pair={key}>
                <ListRow title={names(e)} meta={summary(e)} selected={isChosen(e)} icon={!e.stored && <Tag>automatique</Tag>}
                  onSelect={() => app.selection.select({ kind: 'pair', a: e.pair.a, b: e.pair.b })} />
              </li>
            );
          })}
        </ul>
        {shown.length < found.length && (
          <div class="list-more"><Button variant="quiet" wide onClick={() => setLimit(shown.length + PAGE)}>Afficher la suite ({found.length - shown.length})</Button></div>
        )}
      </div>
      {automatic > 0 && (
        <div class="relations-derived">
          <Check label="Tenir compte des relations automatiques" checked={useDerived}
            onChange={(on) => { act('Changer les relations automatiques', actions.patchSettings({ useDerived: on })); }} />
        </div>
      )}
    </div>
  );
}
