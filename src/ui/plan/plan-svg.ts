import type { TableSpec } from '../../types.ts';
import { buildScene, stemEnd, type Card, type Scene, type SceneOptions } from './scene.ts';
import { estimate, fitText, wrapText } from './text.ts';

const FONT_SIZE = 16;
/** Un nom n'est jamais écrit plus petit que cela. */
const SMALLEST = 13;
const LINE = 1.15;
/** Largeur courante d'un nom, et largeur au-delà de laquelle il passe sur une ligne de plus. */
const ROOM = { usual: 92, most: 190 };
const PADDING = 16;

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const round = (x: number) => Math.round(x * 10) / 10;

/** Deux lignes si possible, en écartant les places plutôt qu'en réduisant le texte. */
function layoutNames(names: string[]): { room: number; texts: { lines: string[]; size: number }[] } {
  const fit = (name: string, room: number) => {
    const fitted = fitText(name, room, estimate, [FONT_SIZE, 14.5, SMALLEST]);
    return fitted.lines.some((l) => l.endsWith('…')) && !name.trim().endsWith('…') ? undefined : fitted;
  };
  for (let room = ROOM.usual; room <= ROOM.most; room += 6) {
    const texts = names.map((n) => fit(n, room));
    if (texts.every((t) => t !== undefined)) return { room, texts };
  }
  return {
    room: ROOM.most,
    texts: names.map((n) => fit(n, ROOM.most) ?? { lines: wrapText(n, ROOM.most, estimate, SMALLEST), size: SMALLEST }),
  };
}

/** Page A4 à 96 points par pouce, marges déduites, et plus petit nom acceptable une fois imprimé. */
const PAGE = { long: 1030, short: 700 };
const PRINTED = 10.5;

/**
 * Les places côte à côte d'abord, comme à l'écran. Si les noms deviendraient illisibles sur
 * une feuille, serrer sur deux rangs ou tourner la table d'un quart de tour.
 */
function readableScene(spec: TableSpec, card: Card): Scene {
  const wide = card.w + 10;
  const tall = card.h + 8;
  const options: SceneOptions[] = [
    { pitch: wide }, { pitch: wide / 2 }, ...(spec.shape === 'round' ? [] : [
      { pitch: spec.shape === 'layout' ? wide / 2 : tall, turned: true }, ...(spec.shape === 'rect' ? [{ pitch: tall / 2, turned: true }] : []),
    ]),
  ];
  const size = ({ box: { width: w, height: h }, crossings }: Scene) => SMALLEST * Math.min(1, Math.max(
    Math.min(PAGE.long / w, PAGE.short / h), Math.min(PAGE.short / w, PAGE.long / h),
  )) - 5 * crossings;
  let best: Scene | undefined;
  for (const o of options) {
    const scene = buildScene(spec, { ...o, card, margin: PADDING });
    if (size(scene) >= PRINTED) return scene;
    if (!best || size(scene) > size(best)) best = scene;
  }
  return best!;
}

/**
 * Dessin autonome du plan, encadré : le contour des tables et les noms, en noir.
 * `names[s]` est le nom au siège `s`, ou `null` si la place est libre.
 */
export function planSvg(spec: TableSpec, names: readonly (string | null | undefined)[]): string {
  const { room, texts } = layoutNames(names.map((n) => n ?? ''));
  const rows = Math.max(1, ...texts.map((t) => t.lines.length * t.size));
  const card = { w: room, h: Math.max(30, rows * LINE + 6) };
  const scene = readableScene(spec, card);

  const text = (lines: string[], size: number, x: number, y: number, extra = '') => lines.map((line, i) => {
    const dy = (i - (lines.length - 1) / 2) * size * LINE;
    return `  <text x="${round(x)}" y="${round(y + dy)}" dy="0.35em" font-size="${round(size)}" text-anchor="middle"${extra}>${escape(line)}</text>`;
  });
  const shapes = scene.tables.map((t) => (t.r !== undefined
    ? `    <circle cx="${round(t.x)}" cy="${round(t.y)}" r="${round(t.r)}"/>`
    : `    <rect x="${round(t.x - t.w / 2)}" y="${round(t.y - t.h / 2)}" width="${round(t.w)}" height="${round(t.h)}"/>`));
  const occupied = scene.seats.filter((s) => names[s.index]?.trim());
  // Un nom qui a dû reculer reste relié à sa place, sans traverser le texte.
  const stems = occupied.filter((s) => s.stem).map((s) => {
    const end = stemEnd(s, card);
    return `    <line x1="${round(s.edge.x)}" y1="${round(s.edge.y)}" x2="${round(end.x)}" y2="${round(end.y)}" stroke-width="0.75"/>`;
  });
  const labels = occupied.flatMap((s) => text(texts[s.index]!.lines, texts[s.index]!.size, s.x, s.y));
  const titles = scene.tables.length > 1 ? scene.tables.filter((t) => t.name.trim()).flatMap((t) => {
    const fitted = fitText(t.name, Math.max(60, t.w - 16), estimate, [15, SMALLEST]);
    return text(fitted.lines, fitted.size, t.x, t.y, ' fill="#555"');
  }) : [];

  const v = scene.box;
  const [x, y, width, height] = [v.x, v.y, v.width, v.height].map(round) as [number, number, number, number];
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${width} ${height}" width="${width}" height="${height}" font-family="Helvetica, Arial, sans-serif">`,
    `  <rect x="${x}" y="${y}" width="${width}" height="${height}" fill="#fff"/>`,
    `  <rect x="${round(x + 4)}" y="${round(y + 4)}" width="${round(width - 8)}" height="${round(height - 8)}" fill="none" stroke="#000" stroke-width="1.5"/>`,
    '  <g fill="none" stroke="#000" stroke-width="1.5">', ...shapes, ...stems, '  </g>',
    ...titles, ...labels,
    '</svg>', '',
  ].join('\n');
}
