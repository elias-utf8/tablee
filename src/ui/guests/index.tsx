import { useEffect, useRef, useState } from 'preact/hooks';
import * as actions from '../../state/actions.ts';
import { useStore } from '../../state/cell.ts';
import { app } from '../../state/instance.ts';
import { splitNames } from '../../state/model.ts';
import { count } from '../../text.ts';
import { act, removeGuest } from '../inspector/act.ts';
import { displayName, guestSummary, matches } from '../inspector/words.ts';
import { announce, Button, Icon, IconButton, ListRow, TextInput } from '../kit/index.ts';

/** Au-delà, une recherche devient utile. */
const MANY = 12;

/** Garde une liste commencée quand on passe à l'onglet Relations. */
let kept = '';

function AddGuests({ onAdded }: { onAdded: () => void }) {
  const [draft, setText] = useState(kept);
  const setDraft = (text: string) => { kept = text; setText(text); };
  const names = splitNames(draft);
  const add = () => {
    if (names.length === 0) return;
    const before = app.store.get().guests.length;
    act(names.length > 1 ? 'Ajouter des invités' : `Ajouter ${names[0]}`, actions.addGuests(draft));
    const added = app.store.get().guests.length - before;
    if (added > 0) announce(added === 1 ? `${names[0]} fait partie des invités.` : `${added} invités ajoutés.`);
    setDraft('');
    onAdded();
  };
  return (
    <div class="guests-add">
      <TextInput label="Ajouter des invités" hideLabel multiline placeholder="Ajouter des noms" value={draft} onChange={setDraft} onEnter={add}
        end={<IconButton icon="plus" label="Ajouter" disabled={names.length === 0} onClick={add} />} />
      {names.length > 1 && <Button wide onClick={add}>Ajouter {count(names.length, 'invité')}</Button>}
    </div>
  );
}

/** Contenu de l'onglet Invités : ajout et liste. Remplit son parent et défile seul. Aucune prop : lit `app`. */
export function GuestsPanel() {
  const { guests, locks, layout } = useStore(app.store);
  const chosen = useStore(app.selection, (s) => (s.kind === 'guest' ? s.id : undefined));
  const [search, setSearch] = useState('');
  const list = useRef<HTMLUListElement>(null);
  const long = guests.length > MANY;
  const shown = long && search.trim() ? guests.filter((g) => matches(displayName(g), search)) : guests;
  const reserved = new Set(locks.map((l) => l.guest));

  // La personne choisie sur le plan doit être visible dans la liste.
  useEffect(() => { list.current?.querySelector('[data-selected]')?.scrollIntoView({ block: 'nearest' }); }, [chosen]);

  const onKeyDown = (e: KeyboardEvent) => {
    const rows = [...list.current!.querySelectorAll<HTMLElement>('.row')];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[e.key];
    if (to !== undefined) rows[Math.max(0, Math.min(rows.length - 1, to))]!.focus();
    else if (e.key === 'Delete') removeGuest(shown[at]!.id);
    else return;
    e.preventDefault();
  };
  return (
    <div class="guests">
      <AddGuests onAdded={() => {
        setSearch('');
        requestAnimationFrame(() => requestAnimationFrame(() => list.current?.lastElementChild?.scrollIntoView({ block: 'nearest' })));
      }} />
      {long && (
        <div class="list-search">
          <TextInput label="Chercher un invité" hideLabel placeholder="Chercher un invité" value={search} onChange={setSearch}
            end={search && <IconButton icon="close" label="Effacer la recherche" onClick={() => setSearch('')} />} />
        </div>
      )}
      <div class="list-scroll">
        {guests.length === 0 && <p class="list-note">Collez une liste, avec un nom par ligne, ou ajoutez vos invités un par un.</p>}
        {guests.length > 0 && shown.length === 0 && <p class="list-note">Aucun invité ne correspond à cette recherche.</p>}
        <ul ref={list} aria-label="Invités" onKeyDown={onKeyDown}>
          {shown.map((g) => (
            <li key={g.id} data-guest={g.id}>
              <ListRow title={displayName(g)} meta={guestSummary(g, layout) || 'Rien de renseigné'} selected={chosen === g.id}
                icon={reserved.has(g.id) && <Icon name="lock" tone="brass" label="Place réservée" />}
                onSelect={() => app.selection.select({ kind: 'guest', id: g.id })}
                end={<IconButton icon="close" tabindex={-1} label={`Retirer ${displayName(g)}`} onClick={() => removeGuest(g.id)} />} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
