/** Tracés sur une grille de 16, trait de 1,5. */
const PATHS = {
  plus: 'M8 3v10M3 8h10',
  minus: 'M3 8h10',
  check: 'm3 8.5 3.2 3.2L13 4.8',
  close: 'm4 4 8 8M12 4l-8 8',
  more: 'M3.5 8h.01M8 8h.01M12.5 8h.01',
  down: 'm4.5 6.5 3.5 3.5 3.5-3.5',
  up: 'M4.5 9.5 8 6l3.5 3.5',
  right: 'm6.5 4.5 3.5 3.5-3.5 3.5',
  left: 'M9.5 4.5 6 8l3.5 3.5',
  alert: 'M8 1.75a6.25 6.25 0 1 0 0 12.5a6.25 6.25 0 0 0 0-12.5M8 4.8v3.7M8 11v.1',
  info: 'M8 1.75a6.25 6.25 0 1 0 0 12.5a6.25 6.25 0 0 0 0-12.5M8 7.4v3.7M8 4.9v.1',
  lock: 'M5 7V5.2a3 3 0 0 1 6 0V7M4.5 7h7a1 1 0 0 1 1 1v4.5a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z',
  unlock: 'M5 7V5.2a3 3 0 0 1 5.8-1M4.5 7h7a1 1 0 0 1 1 1v4.5a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z',
  undo: 'M5.5 3 2.5 6l3 3M2.5 6h7a3.5 3.5 0 0 1 0 7H6',
  redo: 'm10.5 3 3 3-3 3M13.5 6h-7a3.5 3.5 0 0 0 0 7H10',
  export: 'M8 10V2.5M5 5.5l3-3 3 3M3 9.5v3a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-3',
  import: 'M8 2.5V10M5 7l3 3 3-3M3 9.5v3a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-3',
  image: 'M3.5 3h9a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM3 11l3-3 2.5 2.5L10.5 8.5 13 11M10.5 5.9v.1',
  print: 'M4.5 6V2.5h7V6M4.5 11.5h-1a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v3.5a1 1 0 0 1-1 1h-1M4.5 9.5h7v4h-7Z',
  trash: 'M3 4.5h10M6.5 4.5V2.5h3v2M4.5 4.5l.5 9h6l.5-9M6.8 7v4M9.2 7v4',
  rotate: 'M13 8a5 5 0 1 1-1.5-3.5M12 2v3H9',
  sliders: 'M2.5 5h6M11.5 5h2M2.5 11h2M7.5 11h6M10 3.5v3M6 9.5v3',
  users: 'M6 7.5a2.3 2.3 0 1 0 0-4.6a2.3 2.3 0 0 0 0 4.6ZM1.8 13c0-2.3 1.8-3.8 4.2-3.8s4.2 1.5 4.2 3.8M10.5 3.2a2.2 2.2 0 0 1 0 4.1M11.8 9.5c1.5.5 2.4 1.7 2.4 3.5',
  table: 'M5 5.5h6v5H5ZM6.5 3h3M6.5 13h3M2.8 7v2M13.2 7v2',
  link: 'M6.5 9.5a2.5 2.5 0 0 0 3.6 0l2.2-2.2a2.5 2.5 0 0 0-3.6-3.6l-.9.9M9.5 6.5a2.5 2.5 0 0 0-3.6 0L3.7 8.7a2.5 2.5 0 0 0 3.6 3.6l.9-.9',
  search: 'M7 2.8a4.2 4.2 0 1 0 0 8.4a4.2 4.2 0 0 0 0-8.4M10.2 10.2l3.3 3.3',
} as const;

export type IconName = keyof typeof PATHS;

/** Décorative par défaut ; avec `label`, elle porte elle-même une information. */
export function Icon({ name, label, tone }: { name: IconName; label?: string; /** Laiton : place réservée. */ tone?: 'brass' | 'bad' | 'muted' }) {
  return (
    <svg class={`icon icon-${name}${tone ? ` tone-${tone}` : ''}`} viewBox="0 0 16 16" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true' as const })}>
      <path d={PATHS[name]} />
    </svg>
  );
}
