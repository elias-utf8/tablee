import { describe, expect, it } from 'vitest';
import { openSlots } from '../../src/layout.ts';
import { buildScene, CARD, fitScene, NOTE, placeNotes, seatTowards, toDrawing, toLayout, type Scene } from '../../src/ui/plan/scene.ts';
import type { TableSpec } from '../../src/types.ts';
import { auto, LAYOUTS } from './fixtures.ts';

const WIDE = { width: 780, height: 740 };
const PHONE = { width: 366, height: 560 };

function overlapsOf({ seats, tables }: Scene): string[] {
  const found: string[] = [];
  seats.forEach((a, i) => {
    seats.slice(0, i).forEach((b) => {
      if (Math.abs(a.x - b.x) < CARD.w + 2 && Math.abs(a.y - b.y) < CARD.h + 2) found.push(`${a.id} / ${b.id}`);
    });
    for (const t of tables) {
      const [dx, dy] = [Math.max(0, Math.abs(a.x - t.x) - CARD.w / 2), Math.max(0, Math.abs(a.y - t.y) - CARD.h / 2)];
      if (t.r !== undefined ? Math.hypot(dx, dy) < t.r : dx < t.w / 2 && dy < t.h / 2) found.push(`${a.id} sur ${t.id}`);
    }
  });
  return found;
}
/** Toutes les places qu'on atteint aux flèches depuis la première. */
function reachable({ seats }: Scene): number {
  const seen = new Set([0]);
  for (const from of seen) {
    for (const d of [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }]) {
      const to = seatTowards(seats, from, d);
      if (to !== undefined) seen.add(to);
    }
  }
  return seen.size;
}

const cases: [string, TableSpec][] = [
  ...[2, 3, 5, 8, 11, 17, 18, 24, 30, 31, 45, 60].flatMap((n): [string, TableSpec][] => [
    [`rectangle ${n}`, auto(n, n > 2 ? 2 : 0)], [`ronde ${n}`, { shape: 'round', seats: n }],
  ]),
  ...Object.entries(LAYOUTS),
];

describe.each(cases)('%s', (_, spec) => {
  it.each([['grand écran', WIDE, false], ['téléphone', PHONE, true]] as const)('sur %s : rien ne se chevauche et tout se lit', (_name, room, compact) => {
    const { scene, scale } = fitScene(spec, room, compact);
    expect(overlapsOf(scene)).toEqual([]);
    expect(13 * scale).toBeGreaterThanOrEqual(11.99);
    expect(scene.crossings).toBe(0);
    // Le reste s'atteint par Page préc. et Page suiv., dans l'ordre des places.
    expect(reachable(scene)).toBeGreaterThanOrEqual(0.75 * scene.seats.length);
  });
});

it('garde l’ordre des places du solveur', () => {
  const spec = LAYOUTS.mixte!;
  if (spec.shape !== 'layout') throw new Error();
  const scene = buildScene(spec, { pitch: 45, turned: true });
  expect(scene.seats.map((s) => s.id)).toEqual(openSlots(spec.tables, spec.closed).map((s) => s.id));
  expect(scene.seats.map((s) => s.index)).toEqual(scene.seats.map((_, i) => i));
  expect(scene.closed.map((s) => s.id)).toEqual(['2:O2']);
});

it('tourne la vue sans changer le sens des places', () => {
  const scene = buildScene(auto(8), { pitch: 44, turned: true });
  // Le haut du plan passe à droite, de haut en bas : l'ordre reste horaire.
  expect(scene.seats[0]!.x).toBeGreaterThan(0);
  expect(scene.seats[1]!.y).toBeGreaterThan(scene.seats[0]!.y);
});

it('convertit un déplacement à l’écran en centimètres, dessin tourné ou non', () => {
  for (const turned of [false, true]) {
    const view = { turned, pitch: 45 };
    const p = { x: 130, y: -40 };
    const back = toLayout(toDrawing(p, view), view);
    expect(back.x).toBeCloseTo(p.x);
    expect(back.y).toBeCloseTo(p.y);
  }
  // Vers la droite de l'écran, dessin tourné : vers le haut du plan enregistré.
  expect(toLayout({ x: 45, y: 0 }, { turned: true, pitch: 45 })).toEqual({ x: 0, y: -60 });
});

it('ne tourne un grand écran que si les noms seraient trop petits', () => {
  expect(fitScene(auto(11), WIDE, false).scene.turned).toBe(false);
  expect(fitScene(auto(60), WIDE, false).scene.turned).toBe(true);
  expect(fitScene(auto(8), PHONE, true).scene.turned).toBe(true);
});

describe('notes des ententes', () => {
  const ring = (spec: TableSpec) => {
    const { seats } = fitScene(spec, WIDE, false).scene;
    return seats.map((a, i) => ({ a, b: seats[(i + 1) % seats.length]!, needed: false }));
  };
  it.each(cases.filter(([name]) => name !== 'salle'))('%s : aucune note n’en couvre une autre', (_, spec) => {
    const spots = placeNotes(ring(spec), []).filter((p) => p !== undefined);
    expect(spots.length).toBeGreaterThan(0);
    spots.forEach((p, i) => spots.slice(0, i).forEach((q) => {
      expect(Math.abs(p.x - q.x) >= NOTE.w || Math.abs(p.y - q.y) >= NOTE.h).toBe(true);
    }));
  });
  it('omet une note sans place, sauf si elle est nécessaire', () => {
    const [link] = ring(auto(8));
    const everywhere = [{ x: 0, y: 0, w: 1e4, h: 1e4 }];
    expect(placeNotes([link!], everywhere)).toEqual([undefined]);
    expect(placeNotes([{ ...link!, needed: true }], everywhere)[0]).toBeDefined();
  });
});
