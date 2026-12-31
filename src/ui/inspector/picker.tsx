import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { GuestEntry } from '../../state/model.ts';
import { Icon } from '../kit/index.ts';
import { displayName, guestSummary, plain } from './words.ts';

const SHOWN = 50;

/** Personnes dont le nom contient ce texte, celles dont un mot commence ainsi d'abord. */
export function findPeople(people: readonly GuestEntry[], text: string): GuestEntry[] {
  const search = plain(text);
  if (!search) return [...people];
  const found = people.map((g) => ({ g, name: plain(displayName(g)) })).filter((x) => x.name.includes(search));
  const starts = (name: string) => name.split(/[\s-]+/).some((w) => w.startsWith(search)) || name.startsWith(search);
  return [...found.filter((x) => starts(x.name)), ...found.filter((x) => !starts(x.name))].map((x) => x.g);
}

/** Champ qui cherche un invité par son nom. Choisir vide le champ et appelle `onPick`. */
export function PersonPicker({ label, placeholder, people, openNow = false, onPick, onCancel }: {
  label: string; placeholder: string; people: readonly GuestEntry[];
  /** Prend le focus et montre la liste dès l'arrivée à l'écran. */
  openNow?: boolean; onPick: (id: string) => void; /** Échap, quand la liste est fermée ou vide. */ onCancel?: () => void;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(openNow);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLUListElement>(null);
  const found = open ? findPeople(people, text) : [];
  const shown = found.slice(0, SHOWN);
  const at = Math.min(active, shown.length - 1);

  useLayoutEffect(() => { if (openNow) input.current?.focus(); }, []);
  useLayoutEffect(() => { if (open) box.current?.scrollIntoView({ block: 'nearest' }); }, [open]);
  useLayoutEffect(() => {
    // Défiler dans la liste seulement, pas dans la page.
    const [list, item] = [box.current, box.current?.children[at] as HTMLElement | undefined];
    if (!list || !item) return;
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop;
    else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight;
  }, [at, open]);

  const close = () => { setOpen(false); setActive(0); };
  const pick = (g: GuestEntry | undefined) => {
    if (!g) return;
    setText('');
    close();
    onPick(g.id);
  };
  return (
    <div class="picker">
      <label class="visually-hidden" for={id}>{label}</label>
      <input id={id} ref={input} class="input" type="text" role="combobox" autocomplete="off" spellcheck={false} placeholder={placeholder} value={text}
        aria-expanded={open} aria-controls={open ? `${id}-list` : undefined} aria-autocomplete="list"
        aria-activedescendant={open && at >= 0 ? `${id}-${at}` : undefined}
        onInput={(e) => { setText(e.currentTarget.value); setActive(0); setOpen(true); }}
        onClick={() => setOpen(true)} onBlur={close}
        onKeyDown={(e) => {
          if (e.isComposing) return;
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!open) setOpen(true);
            else if (shown.length > 0) setActive((at + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            if (open) pick(shown[at]); else setOpen(true);
          } else if (e.key === 'Escape' && (open || text || onCancel)) {
            e.preventDefault();
            e.stopPropagation();
            if (open) close(); else if (text) setText(''); else onCancel?.();
          }
        }} />
      {open && (
        <ul class="picker-list" role="listbox" id={`${id}-list`} aria-label={label} ref={box} onMouseDown={(e) => e.preventDefault()}>
          {shown.map((g, i) => {
            const about = guestSummary(g, undefined);
            return (
              <li key={g.id} id={`${id}-${i}`} role="option" aria-selected={i === at} onClick={() => pick(g)} onPointerMove={() => setActive(i)}>
                <span>{displayName(g)}</span>{about && <small>{about}</small>}
              </li>
            );
          })}
          {shown.length === 0 && <li class="picker-note" role="presentation">{people.length === 0 ? 'Personne à proposer.' : 'Aucun invité de ce nom.'}</li>}
          {found.length > SHOWN && <li class="picker-note" role="presentation">Tapez un nom pour voir les autres.</li>}
        </ul>
      )}
      <Icon name={openNow ? 'search' : 'plus'} />
    </div>
  );
}
