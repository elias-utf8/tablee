import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { GuestEntry } from '../../state/model.ts';
import { Icon } from '../kit/index.ts';

/** Sections laissées ouvertes : elles le restent quand on passe d'une fiche à l'autre. */
const opened = new Set<string>();

/** Section repliée. `summary` dit ce qu'elle contient déjà : rien n'est caché sans indice. */
export function Fold({ name, title, summary, children }: { name: string; title: string; summary?: string; children: ComponentChildren }) {
  const [open, setOpen] = useState(opened.has(name));
  return (
    <details class="fold" open={open} onToggle={(e) => {
      const now = e.currentTarget.open;
      if (now) opened.add(name); else opened.delete(name);
      setOpen(now);
    }}>
      <summary>
        <span class="fold-title">{title}</span>
        {!open && summary && <span class="fold-summary">{summary}</span>}
        <Icon name="right" />
      </summary>
      <div class="fold-body">{children}</div>
    </details>
  );
}

/** Libellé visible au-dessus d'un groupe de segments. */
export function Labelled({ label, children }: { label: string; children: ComponentChildren }) {
  return <div class="labelled"><span class="label" aria-hidden="true">{label}</span>{children}</div>;
}

/** Vrai sur téléphone, où le dessin peut être tourné. */
export function usePhone(): boolean {
  const [query] = useState(() => window.matchMedia('(max-width: 719px)'));
  const [phone, setPhone] = useState(query.matches);
  useEffect(() => {
    const update = () => setPhone(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [query]);
  return phone;
}

export const byId = (guests: readonly GuestEntry[]) => new Map(guests.map((g) => [g.id, g]));
