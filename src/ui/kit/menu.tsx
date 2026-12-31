import type { ComponentChildren } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { step } from './focus.ts';
import { Icon, type IconName } from './icon.tsx';

export interface MenuAction {
  label: string;
  onSelect: () => void;
  icon?: IconName;
  /** Précision sous l'action. */
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  /** Présent : l'action est une option qu'on coche. */
  checked?: boolean;
  /** Une option parmi plusieurs, plutôt qu'une bascule. */
  radio?: boolean;
}
/** `null` : un trait de séparation. */
export type MenuItem = MenuAction | { heading: string } | null;

export interface MenuProps {
  /** Contenu du bouton. Pour une icône seule, donner aussi `label`. */
  children?: ComponentChildren;
  icon?: IconName;
  /** Nom du bouton quand il n'a pas de texte. */
  label?: string;
  variant?: 'primary' | 'secondary' | 'quiet';
  /** Flèche vers le bas à droite du texte. */
  caret?: boolean;
  align?: 'start' | 'end';
  disabled?: boolean;
  items: readonly MenuItem[];
}

const isAction = (i: MenuItem): i is MenuAction => i !== null && 'label' in i;
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function Menu({ children, icon, label, variant = 'secondary', caret = false, align = 'start', disabled, items }: MenuProps) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<'first' | 'last' | undefined>();
  const typed = useRef({ text: '', at: 0 });

  const entries = () => [...list.current!.querySelectorAll<HTMLButtonElement>('.menu-item')];
  const close = (refocus: boolean) => {
    setOpen(undefined);
    if (refocus) trigger.current?.focus();
  };

  useLayoutEffect(() => {
    const el = list.current;
    if (!open || !el) return;
    // Au-dessus de tout, y compris d'un dialogue ; sans l'API, la position fixe suffit.
    if (typeof el.showPopover === 'function') { el.popover = 'manual'; el.showPopover(); }
    const place = () => {
      const r = trigger.current!.getBoundingClientRect();
      const [w, h] = [el.offsetWidth, el.offsetHeight];
      const x = align === 'end' ? r.right - w : r.left;
      const below = r.bottom + 4 + h <= window.innerHeight - 8 || r.top < h + 12;
      el.style.left = `${Math.max(8, Math.min(x, window.innerWidth - w - 8))}px`;
      el.style.top = `${Math.max(8, below ? r.bottom + 4 : r.top - h - 4)}px`;
    };
    place();
    entries().at(open === 'last' ? -1 : 0)?.focus();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      const t = e.target as Node;
      if (!list.current?.contains(t) && !trigger.current?.contains(t)) close(false);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);

  const onListKey = (e: KeyboardEvent) => {
    const all = entries();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const next = step(e.key, at, all.length, 'y');
    if (next !== undefined) all[next]?.focus();
    else if (e.key === 'Escape') close(true);
    // Revenir au bouton d'abord : Tab repart de là.
    else if (e.key === 'Tab') { close(true); return; }
    else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = Date.now();
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : '') + plain(e.key), at: now };
      const from = typed.current.text.length > 1 ? at : at + 1;
      [...all.slice(from), ...all.slice(0, from)].find((b) => plain(b.textContent ?? '').startsWith(typed.current.text))?.focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <>
      <button ref={trigger} type="button" id={`${id}-b`} disabled={disabled} aria-haspopup="menu" aria-expanded={open !== undefined}
        aria-controls={open ? id : undefined} aria-label={label} title={children ? undefined : label}
        class={`btn${variant === 'secondary' ? '' : ` btn-${variant}`}${children ? '' : ' btn-icon'}`}
        onClick={() => (open ? close(false) : setOpen('first'))}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          e.preventDefault();
          setOpen(e.key === 'ArrowUp' ? 'last' : 'first');
        }}>
        {icon && <Icon name={icon} />}{children}{caret && <Icon name="down" />}
      </button>
      {open && (
        <div ref={list} id={id} class="menu" role="menu" aria-labelledby={`${id}-b`} onKeyDown={onListKey}>
          {items.map((item, i) => {
            if (item === null) return <hr key={i} />;
            if (!isAction(item)) return <div key={i} class="menu-label" role="presentation">{item.heading}</div>;
            const role = item.checked === undefined ? 'menuitem' : item.radio ? 'menuitemradio' : 'menuitemcheckbox';
            return (
              <button key={i} type="button" class={`menu-item${item.danger ? ' danger' : ''}`} role={role} tabindex={-1}
                aria-checked={item.checked} aria-disabled={item.disabled || undefined}
                onClick={() => { if (item.disabled) return; close(true); item.onSelect(); }}>
                {item.checked ? <Icon name="check" /> : item.icon && <Icon name={item.icon} />}
                <span>{item.label}{item.hint && <small>{item.hint}</small>}</span>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
