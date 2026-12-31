import type { ComponentChildren } from 'preact';
import { step } from './focus.ts';

export type Option<T> = readonly [value: T, label: string, note?: string];

/** Un choix parmi deux à quatre valeurs, toutes visibles. Les flèches changent la valeur. */
export function Segmented<T extends string | number>({ label, value, options, fill = false, disabled = false, onChange }: {
  label: string; value: T; options: readonly Option<T>[]; /** Occupe toute la largeur. */ fill?: boolean; disabled?: boolean;
  onChange: (value: T) => void;
}) {
  const current = options.findIndex(([v]) => v === value);
  return (
    <div class={`segmented${fill ? ' fill' : ''}`} role="radiogroup" aria-label={label}
      onKeyDown={(e) => {
        const next = step(e.key, Math.max(0, current), options.length);
        if (next === undefined || disabled) return;
        e.preventDefault();
        (e.currentTarget.children[next] as HTMLElement).focus();
        onChange(options[next]![0]);
      }}>
      {options.map(([v, text, note], i) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} disabled={disabled}
          tabindex={i === Math.max(0, current) ? 0 : -1} onClick={() => { if (v !== value) onChange(v); }}>{text}{note && <> <small>{note}</small></>}</button>
      ))}
    </div>
  );
}

export interface Tab<T extends string> { id: T; label: string; count?: number }

/** `name` relie les onglets à leur `TabPanel`. */
export function Tabs<T extends string>({ name, label, value, tabs, onChange }: {
  name: string; label: string; value: T; tabs: readonly Tab<T>[]; onChange: (id: T) => void;
}) {
  const current = tabs.findIndex((t) => t.id === value);
  return (
    <div class="tabs" role="tablist" aria-label={label}
      onKeyDown={(e) => {
        const next = step(e.key, current, tabs.length, 'x');
        if (next === undefined) return;
        e.preventDefault();
        (e.currentTarget.children[next] as HTMLElement).focus();
        onChange(tabs[next]!.id);
      }}>
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" id={`${name}-tab-${t.id}`} aria-controls={t.id === value ? `${name}-panel-${t.id}` : undefined}
          aria-selected={t.id === value} tabindex={t.id === value ? 0 : -1} onClick={() => onChange(t.id)}>
          {t.label}{t.count !== undefined && <span class="count num">{` ${t.count}`}</span>}
        </button>
      ))}
    </div>
  );
}

export function TabPanel({ name, tab, children }: { name: string; tab: string; children: ComponentChildren }) {
  return <div class="tab-panel" role="tabpanel" id={`${name}-panel-${tab}`} aria-labelledby={`${name}-tab-${tab}`}>{children}</div>;
}
