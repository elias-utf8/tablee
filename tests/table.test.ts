import { describe, expect, it } from 'vitest';
import { buildTable, weightForDistance } from '../src/table.ts';
import { InputError } from '../src/types.ts';

describe('table rectangulaire', () => {
  // Haut : 0 1 2, bout droit : 3, bas (droite à gauche) : 4 5 6, bout gauche : 7.
  const t = buildTable({ shape: 'rect', top: 3, bottom: 3, left: 1, right: 1 });
  const w = (a: number, b: number) => t.w[a * t.n + b]!;

  it('applique les poids du brief', () => {
    expect(w(0, 1)).toBe(1);
    expect(w(0, 2)).toBe(0);
    expect(w(1, 5)).toBeCloseTo(0.7);
    expect(w(1, 4)).toBeCloseTo(0.4);
    expect(w(0, 4)).toBe(0);
  });

  it('relie les bouts de table aux places d’angle', () => {
    expect(t.adjacent[3 * 8 + 2]).toBe(1);
    expect(t.adjacent[3 * 8 + 4]).toBe(1);
    expect(t.adjacent[7 * 8 + 0]).toBe(1);
    expect(t.adjacent[7 * 8 + 6]).toBe(1);
    expect(w(3, 1)).toBeCloseTo(0.4);
    expect(w(3, 7)).toBe(0);
  });

  it('gère les côtés inégaux', () => {
    const u = buildTable({ shape: 'rect', top: 2, bottom: 1, left: 0, right: 0 });
    expect(u.w[0 * 3 + 2]).toBeCloseTo(0.55);
    expect(u.w[1 * 3 + 2]).toBeCloseTo(0.55);
    expect(u.symmetryGroups[0]).toHaveLength(2);
  });

  it('a 4 symétries, et repère les places pour gauchers', () => {
    expect(t.symmetryGroups[0]).toHaveLength(4);
    expect(t.features.leftHanded).toEqual([0, 0, 1, 1, 0, 0, 1, 1]);
  });
});

describe('table ronde', () => {
  it('a 2n symétries et exactement deux voisins par siège', () => {
    const t = buildTable({ shape: 'round', seats: 8 });
    expect(t.symmetryGroups[0]).toHaveLength(16);
    for (let s = 0; s < 8; s++) {
      expect(t.adjacent.slice(s * 8, s * 8 + 8).reduce((a, b) => a + b)).toBe(2);
    }
  });

  it('fait compter le siège opposé à une petite table seulement', () => {
    expect(buildTable({ shape: 'round', seats: 6 }).w[3]).toBeGreaterThan(0.2);
    expect(buildTable({ shape: 'round', seats: 12 }).w[6]).toBe(0);
  });

  it('interpole les poids selon la distance', () => {
    expect([0.5, 0.6, 0.9, 1.08, 1.8, 3].map(weightForDistance)).toEqual([1, 1, 0.7, 0.4, 0, 0]
      .map((x) => expect.closeTo(x, 9)));
  });
});

describe('poids symétriques', () => {
  it.each([1, 2, 3, 4, 7, 11])('table ronde de %i', (n) => {
    const { w } = buildTable({ shape: 'round', seats: n });
    for (let s = 0; s < n; s++) {
      for (let t = 0; t < n; t++) expect(w[s * n + t]).toBe(w[t * n + s]);
    }
  });
});

it('refuse une table invalide', () => {
  expect(() => buildTable({ shape: 'round', seats: 0 })).toThrow(InputError);
  expect(() => buildTable({ shape: 'rect', top: 1.5, bottom: 1, left: 0, right: 0 })).toThrow(InputError);
  expect(() => buildTable({ shape: 'round', seats: 4, kitchenSeats: [4] })).toThrow(InputError);
});
