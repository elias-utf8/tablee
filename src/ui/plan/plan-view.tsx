import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { openSlots, snapTable, type Point } from '../../layout.ts';
import { signed } from '../../text.ts';
import type { Plan, TableSpec } from '../../types.ts';
import {
  AUTO_TABLE, buildScene, CARD, fitScene, linkPath, namePosition, NOTE, placeNotes, seatTowards, stemEnd, toDrawing, toLayout, type Scene, type SceneTable,
} from './scene.ts';
import { planSvg } from './plan-svg.ts';
import { fitText, measureName } from './text.ts';

export type Tone = 'good' | 'bad' | 'neutral';
export const toneOf = (affinity: number): Tone => (affinity >= 0.05 ? 'good' : affinity <= -0.05 ? 'bad' : 'neutral');

export interface Insets { top?: number; right?: number; bottom?: number; left?: number }
export interface PlanViewProps {
  spec: TableSpec;
  /** Plan affiché. Sans lui, les places montrent leur numéro. */
  plan?: Plan | undefined;
  /** Nom de chaque invité, par identifiant. */
  names: ReadonlyMap<string, string>;
  locks?: readonly { seat: number; guest: string }[];
  /** Repères des places. Par défaut, ceux de `spec`. */
  accessibleSeats?: readonly number[];
  kitchenSeats?: readonly number[];
  selectedSeat?: number | undefined;
  /** Identifiant de table, ou `AUTO_TABLE` pour la table unique. */
  selectedTable?: string | undefined;
  /** Montrer toutes les ententes, et pas seulement les difficiles. */
  showAllLinks?: boolean;
  /** Ancien plan gardé à l'écran alors que les règles sont impossibles. */
  dimmed?: boolean;
  busy?: boolean;
  /** Téléphone : le dessin peut tourner d'un quart de tour. */
  compact?: boolean;
  /** Pixels couverts par des commandes flottantes, à laisser libres. */
  insets?: Insets;
  /** `undefined` quand on retire la sélection. */
  onSelectSeat?: (seat: number | undefined) => void;
  onSelectTable?: (table: string | undefined) => void;
  /** Position visée, en centimètres. `reach` à 0 : pas d'aimantage (clavier). */
  onMoveTable?: (table: string, target: Point, reach?: number) => void;
  /** Remettre une place retirée. */
  onRestoreSeat?: (slot: string) => void;
}

const NUDGE = 10;
const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
};

interface Drag { id: string; pointer: number; from: Point; origin: Point; target: Point; moved: boolean }

const isActivation = (e: KeyboardEvent) => e.key === 'Enter' || e.key === ' ';

function TableShape({ t, class: name }: { t: Pick<SceneTable, 'x' | 'y' | 'w' | 'h' | 'r'>; class: string }) {
  return t.r !== undefined
    ? <circle class={name} cx={t.x} cy={t.y} r={t.r} />
    : <rect class={name} x={t.x - t.w / 2} y={t.y - t.h / 2} width={t.w} height={t.h} rx="8" />;
}

export function PlanView({
  spec, plan, names, locks = [], accessibleSeats = spec.accessibleSeats ?? [], kitchenSeats = spec.kitchenSeats ?? [],
  selectedSeat, selectedTable, showAllLinks = false, dimmed = false, busy = false, compact = false, insets = {},
  onSelectSeat, onSelectTable, onMoveTable, onRestoreSeat,
}: PlanViewProps) {
  const root = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [drag, setDrag] = useState<Drag>();
  const [focused, setFocused] = useState(0);
  const [, redraw] = useState(0);
  const chosen = useRef<Pick<Scene, 'turned' | 'pitch'> | undefined>(undefined);
  const { top = 0, right = 0, bottom = 0, left = 0 } = insets;

  useLayoutEffect(() => {
    const el = root.current!;
    const measure = () => setSize((s) => (s.width === el.clientWidth && s.height === el.clientHeight
      ? s : { width: el.clientWidth, height: el.clientHeight }));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    // Les noms se mesurent avec la vraie police, une fois chargée.
    let alive = true;
    document.fonts?.load('550 14px "Bricolage Grotesque Variable"').then(() => { if (alive) redraw((n) => n + 1); }, () => {});
    return () => { alive = false; observer.disconnect(); };
  }, []);

  const room = { width: Math.max(80, size.width - left - right - 16), height: Math.max(80, size.height - top - bottom - 16) };
  const shape = JSON.stringify([spec, compact, room]);
  const { scene, scale } = useMemo(() => fitScene(spec, room, compact, chosen.current), [shape]);
  chosen.current = scene;

  const layout = spec.shape === 'layout' ? spec : undefined;
  // Pendant un glissement, montrer le résultat aimanté sans rien enregistrer.
  const preview = drag?.moved && layout
    ? buildScene({ ...layout, tables: layout.tables.map((t) => (t.id === drag.id ? { ...t, ...snapTable(layout.tables, t.id, drag.target) } : t)) }, scene)
    : undefined;
  const shown = preview ?? scene;
  // Une place qui n'apparaît que pendant le glissement n'a pas encore de numéro.
  const numberOf = new Map(layout ? openSlots(layout.tables, layout.closed).map((s, i) => [s.id, i]) : scene.seats.map((s) => [s.id, s.index]));

  const seatOf = new Map(plan?.seats.flatMap((id, s) => (id === null ? [] : [[id, s] as const])));
  const lockAt = new Map(locks.map((l) => [l.seat, l.guest]));
  // Ceux d'en face et en diagonale ne se montrent que pour la personne choisie.
  const ties = [
    ...(plan?.neighbors ?? []).map((e) => ({ ...e, far: false })), ...(plan?.across ?? []).map((e) => ({ ...e, far: true })),
  ];
  const links = preview ? [] : ties.flatMap((e) => {
    const [a, b] = [scene.seats[seatOf.get(e.a) ?? -1], scene.seats[seatOf.get(e.b) ?? -1]];
    if (e.far && selectedSeat !== a?.index && selectedSeat !== b?.index) return [];
    return a && b ? [{ a, b, far: e.far, affinity: e.affinity, tone: toneOf(e.affinity), near: selectedSeat === a.index || selectedSeat === b.index }] : [];
  });
  const marked = links.filter((l) => l.tone === 'bad' || l.near).map((l) => linkPath(l.a, l.b).middle);
  const tableNames = shown.tables.filter((t) => t.name.trim()).map((t) => {
    const { lines, size: font } = fitText(t.name, Math.max(40, t.w - 24), measureName);
    // Largeur approchée, un peu large : elle ne sert qu'à tenir les notes à distance.
    const w = Math.max(...lines.map((line) => line.length)) * font * 0.56;
    return { id: t.id, lines, font, ...namePosition(t, marked), w, h: lines.length * 15 };
  });
  const visible = links.filter((l) => l.tone === 'bad' || l.near || showAllLinks);
  const notes = new Map(placeNotes(visible.map((l) => ({ ...l, needed: !l.far && (l.tone === 'bad' || l.near) })), tableNames).map((p, i) => [visible[i]!, p]));
  const near = new Set(links.filter((l) => l.near && !l.far).flatMap((l) => [l.a.index, l.b.index]));
  const nameOf = (id: string | undefined | null) => (id ? names.get(id)?.trim() || 'Sans nom' : undefined);

  // Garder à l'écran la place ou la table choisie, si le dessin défile.
  useEffect(() => {
    const target = svg.current?.querySelector('.seat[aria-pressed=true], .plan-table[aria-pressed=true]');
    const el = root.current;
    if (!target || !el || drag) return;
    const [r, v] = [target.getBoundingClientRect(), el.getBoundingClientRect()];
    const [x0, x1, y0, y1] = [v.left + left, v.right - right, v.top + top, v.bottom - bottom];
    if (r.left < x0 || r.right > x1) el.scrollLeft += (r.left + r.right - x0 - x1) / 2;
    if (r.top < y0 || r.bottom > y1) el.scrollTop += (r.top + r.bottom - y0 - y1) / 2;
  }, [selectedSeat, selectedTable, scene, scale]);
  // Un dessin plus large que l'écran s'ouvre centré.
  const wide = scene.box.width * scale > room.width;
  useLayoutEffect(() => {
    const el = root.current!;
    if (wide && selectedSeat === undefined) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, [wide, scene.turned, size.width]);

  // Imprimer, c'est imprimer l'image exportée : noms entiers, sans ententes ni sélection.
  const printed = useRef((): string => '');
  printed.current = () => planSvg(spec, plan ? plan.seats.map((id) => nameOf(id)) : []);
  useEffect(() => {
    let sheet: HTMLElement | undefined;
    const before = () => {
      document.querySelectorAll('.plan-print').forEach((old) => old.remove());
      sheet = document.createElement('div');
      sheet.className = 'plan-print';
      sheet.innerHTML = printed.current();
      document.body.append(sheet);
    };
    const after = () => sheet?.remove();
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      after();
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);

  const point = (e: PointerEvent): Point => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return { x: p.x, y: p.y };
  };
  const start = (e: PointerEvent, id: string) => {
    const t = layout?.tables.find((x) => x.id === id);
    if (!t || !onMoveTable || e.button !== 0 || !e.isPrimary) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const origin = { x: t.x, y: t.y };
    setDrag({ id, pointer: e.pointerId, from: point(e), origin, target: origin, moved: false });
  };
  const move = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    const p = point(e);
    const d = { x: p.x - drag.from.x, y: p.y - drag.from.y };
    const by = toLayout(d, scene);
    setDrag({
      ...drag, moved: drag.moved || Math.hypot(d.x, d.y) * scale > 5,
      target: { x: drag.origin.x + by.x, y: drag.origin.y + by.y },
    });
  };
  const toggleTable = (id: string) => onSelectTable?.(selectedTable === id ? undefined : id);
  const drop = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    setDrag(undefined);
    if (drag.moved) onMoveTable?.(drag.id, drag.target);
    else toggleTable(drag.id);
  };
  // Échap abandonne un glissement en cours, sans rien fermer d'autre.
  useEffect(() => {
    if (!drag) return;
    const cancel = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      setDrag(undefined);
    };
    window.addEventListener('keydown', cancel, true);
    return () => window.removeEventListener('keydown', cancel, true);
  }, [drag !== undefined]);

  const count = scene.seats.length;
  const stop = Math.min(selectedSeat ?? focused, count - 1);
  const goTo = (seat: number | undefined) => {
    if (seat === undefined) return;
    setFocused(seat);
    const el = svg.current?.querySelector<SVGGElement>(`[data-seat="${seat}"]`);
    el?.focus();
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  const onSeatKey = (e: KeyboardEvent, seat: number) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const arrow = ARROWS[e.key];
    const order: Record<string, number> = { Home: 0, End: count - 1, PageDown: (seat + 1) % count, PageUp: (seat + count - 1) % count };
    if (arrow) goTo(seatTowards(scene.seats, seat, arrow));
    else if (e.key in order) goTo(order[e.key]);
    else if (isActivation(e)) { if (!e.repeat) onSelectSeat?.(selectedSeat === seat ? undefined : seat); }
    else return;
    e.preventDefault();
  };
  const onTableKey = (e: KeyboardEvent, id: string) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = layout?.tables.find((x) => x.id === id);
    const arrow = ARROWS[e.key];
    if (arrow && t && onMoveTable) {
      // La flèche suit l'écran, même si le dessin est tourné.
      const by = toLayout(arrow, { turned: scene.turned, pitch: 60 / NUDGE });
      e.preventDefault();
      onMoveTable(id, { x: t.x + by.x, y: t.y + by.y }, 0);
    } else if (isActivation(e)) {
      e.preventDefault();
      if (!e.repeat) toggleTable(id);
    }
  };

  const held = drag?.moved ? shown.tables.find((t) => t.id === drag.id) : undefined;
  const { box } = scene;
  const classes = [
    'plan', showAllLinks && 'show-all', dimmed && 'dimmed', drag?.moved && 'dragging',
    selectedSeat !== undefined && 'has-selection',
  ].filter(Boolean).join(' ');

  return (
    <div class="plan-view" ref={root} data-turned={scene.turned || undefined}
      style={{ paddingTop: `${top + 8}px`, paddingRight: `${right + 8}px`, paddingBottom: `${bottom + 8}px`, paddingLeft: `${left + 8}px` }}>
      {size.width > 0 && (
        <svg ref={svg} class={classes} role="group" aria-label="Plan de table" aria-busy={busy}
          viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
          width={Math.round(box.width * scale * 10) / 10} height={Math.round(box.height * scale * 10) / 10}>
          {shown.tables.map((t) => {
            const movable = layout !== undefined && onMoveTable !== undefined;
            const places = shown.seats.filter((s) => s.table === t.id).length;
            const label = [t.name.trim() || 'Table', `${places} ${places > 1 ? 'places' : 'place'}`, movable && 'déplaçable avec les flèches'].filter(Boolean).join(', ');
            return (
              <g key={t.id} class={`plan-table${movable ? ' movable' : ''}`} data-table={t.id} role="button" tabindex={0}
                aria-label={label} aria-pressed={selectedTable === t.id}
                // `touch-action` est ignoré dans un SVG : empêcher ici la page de défiler.
                onTouchStart={movable ? (e) => e.preventDefault() : undefined}
                onClick={movable ? undefined : () => toggleTable(t.id)}
                onPointerDown={(e) => start(e, t.id)} onPointerMove={move} onPointerUp={drop} onPointerCancel={() => setDrag(undefined)}
                onKeyDown={(e) => onTableKey(e, t.id)}>
                <TableShape t={t} class="cloth" />
              </g>
            );
          })}
          {held && drag && <TableShape class="hand" t={{ ...held, ...toDrawing(drag.target, scene) }} />}
          {tableNames.map(({ id, lines, font, x, y }) => lines.map((line, i) => (
            <text key={`${id}/${i}`} class="cloth-name" x={x} y={y + (i - (lines.length - 1) / 2) * 15} dy="0.35em" font-size={font} aria-hidden="true">{line}</text>
          )))}
          {shown.seats.map((s) => {
            if (!s.stem) return null;
            const end = stemEnd(s, CARD);
            return <line key={s.id} class="stem" x1={s.edge.x} y1={s.edge.y} x2={end.x} y2={end.y} />;
          })}
          {shown.closed.map((c) => {
            const offered = selectedTable === c.table;
            return (
              <g key={c.id} class={`closed-seat${offered ? ' offered' : ''}`} transform={`translate(${c.x} ${c.y})`} role="button"
                tabindex={offered ? 0 : -1} aria-label="Remettre une place ici" data-slot={c.id}
                onClick={() => onRestoreSeat?.(c.id)}
                onKeyDown={(e) => { if (isActivation(e)) { e.preventDefault(); onRestoreSeat?.(c.id); } }}>
                <title>Remettre une place ici</title>
                <circle class="hit" r="20" />
                <circle class="mark" r="13" />
                <path d="M -5 0 H 5 M 0 -5 V 5" />
              </g>
            );
          })}
          {shown.seats.map((s) => {
            const n = numberOf.get(s.id);
            const locked = n === undefined ? undefined : lockAt.get(n);
            const guest = n === undefined ? undefined : plan ? plan.seats[n] : locked;
            const name = nameOf(guest);
            const isLocked = locked !== undefined && locked === guest;
            const marks = n === undefined ? [] : [accessibleSeats.includes(n) && 'access', kitchenSeats.includes(n) && 'kitchen'].filter((m) => m !== false);
            const hard = links.filter((l) => l.tone === 'bad' && (l.a.index === n || l.b.index === n))
              .map((l) => nameOf(plan?.seats[l.a.index === n ? l.b.index : l.a.index]));
            const label = [
              n === undefined ? 'Nouvelle place' : `Place ${n + 1}`, name ?? 'libre', isLocked && 'place réservée',
              marks.includes('access') && "facile d'accès", marks.includes('kitchen') && 'près de la cuisine',
              ...hard.map((h) => `entente difficile avec ${h}`),
            ].filter(Boolean).join(', ');
            const pad = (isLocked ? 15 : 0) - (marks.length > 0 ? 12 : 0);
            const text = name ? fitText(name, CARD.w - 10 - (isLocked ? 15 : 0) - (marks.length > 0 ? 12 : 0), measureName)
              : { lines: [plan ? 'Libre' : n === undefined ? '' : String(n + 1)], size: 14 };
            const pressed = n !== undefined && selectedSeat === n;
            return (
              <g key={s.id} class={`seat${name ? '' : ' empty'}${n !== undefined && near.has(n) && !pressed ? ' near' : ''}`}
                transform={`translate(${s.x} ${s.y})`} role="button" data-seat={n} tabindex={n === stop ? 0 : -1}
                aria-label={label} aria-pressed={pressed}
                onFocus={() => { if (n !== undefined) setFocused(n); }}
                onClick={() => { if (n !== undefined) onSelectSeat?.(pressed ? undefined : n); }}
                onKeyDown={(e) => { if (n !== undefined) onSeatKey(e, n); }}>
                <title>{label}</title>
                <rect class="hit" x={-CARD.w / 2 - 3} y={-CARD.h / 2 - 3} width={CARD.w + 6} height={CARD.h + 6} />
                <rect class="ring" x={-CARD.w / 2 - 3} y={-CARD.h / 2 - 3} width={CARD.w + 6} height={CARD.h + 6} rx="7" />
                <rect class="box" x={-CARD.w / 2} y={-CARD.h / 2} width={CARD.w} height={CARD.h} rx="4" />
                {isLocked && (
                  <g class="lock" transform={`translate(${-CARD.w / 2 + 11} 0)`}>
                    <path d="M -2.5 -1 v -2 a 2.5 2.5 0 0 1 5 0 v 2" /><rect class="body" x="-3.5" y="-1" width="7" height="5.5" rx="1" />
                  </g>
                )}
                {marks.map((m, i) => (
                  <path key={m} class="seat-mark" transform={`translate(${CARD.w / 2 - 9} ${marks.length > 1 ? (i ? 8 : -8) : 0})`}
                    d={m === 'access' ? 'M -5 5 H 5 M -3 5 V -5 H 3 V 5 M 0.9 0 V 0.1' : 'M -4.5 -1.5 H 4.5 V 2 a 2.5 2.5 0 0 1 -2.5 2.5 H -2 A 2.5 2.5 0 0 1 -4.5 2 Z M -1.5 -4.5 H 1.5'} />
                ))}
                {text.lines.map((line, i) => (
                  <text key={i} class="name" x={pad / 2} y={(i - (text.lines.length - 1) / 2) * 14.5} dy="0.35em" font-size={text.size}>{line}</text>
                ))}
              </g>
            );
          })}
          <g class="ties" aria-hidden="true">
            {links.map((link) => {
              const { a, b, far, affinity, tone, near: mine } = link;
              const { d } = linkPath(a, b);
              const note = notes.get(link);
              return (
                <g key={`${a.id}/${b.id}`} class={`tie ${tone}${mine ? ' near' : ''}${far ? ' far' : ''}`}>
                  <path d={d} stroke-width={1.5 + 4 * Math.abs(affinity)} />
                  {note && (
                    <g class="note" transform={`translate(${note.x.toFixed(1)} ${note.y.toFixed(1)})`}>
                      <rect x={-NOTE.w / 2} y={-NOTE.h / 2} width={NOTE.w} height={NOTE.h} rx={NOTE.h / 2} />
                      <text dy="0.35em">{signed(affinity)}</text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      )}
    </div>
  );
}

const KEY = [['good', 'Bonne entente'], ['bad', 'Entente difficile'], ['neutral', 'Neutre']] as const;
/** Légende des traits, à montrer avec toutes les ententes. */
export function LinkKey() {
  return (
    <ul class="link-key">
      {KEY.map(([tone, label]) => (
        <li key={tone}><svg class={`tie ${tone}`} viewBox="0 0 28 6" aria-hidden="true"><path d="M 2 3 H 26" /></svg>{label}</li>
      ))}
    </ul>
  );
}
export { AUTO_TABLE };
