import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, pairAffinity } from '../src/affinity.ts';
import { buildModel, formatNeighbors } from '../src/solver.ts';
import type { Guest, Relation, Settings } from '../src/types.ts';
import { randomProblem, round } from './helpers.ts';

function affinity(a: Partial<Guest>, b: Partial<Guest>, r?: Partial<Relation>, s?: Partial<Settings>) {
  return pairAffinity(
    { id: 'a', name: 'Paul', ...a }, { id: 'b', name: 'Léa', ...b },
    r && { a: 'a', b: 'b', ...r }, { ...DEFAULT_SETTINGS, ...s },
  );
}

describe('compatibilité estimée', () => {
  it.each<[string, Partial<Guest>, Partial<Guest>, number]>([
    ['rien de renseigné', {}, {}, 0],
    ['critère renseigné d’un seul côté', { age: 30 }, {}, 0],
    ['même âge', { age: 30 }, { age: 30 }, 1],
    ['40 ans d’écart', { age: 20 }, { age: 60 }, -1],
    ['plus de 40 ans d’écart', { age: 5 }, { age: 90 }, -1],
    ['mêmes intérêts, casse ignorée', { interests: ['Jazz'] }, { interests: ['jazz '] }, 1],
    ['aucun intérêt commun', { interests: ['jazz'] }, { interests: ['foot'] }, 0],
    ['deux timides', { extraversion: 0 }, { extraversion: 0 }, -1],
    ['timide et extraverti', { extraversion: 0 }, { extraversion: 1 }, 1],
    ['deux extravertis', { extraversion: 1 }, { extraversion: 1 }, 0],
    ['bords opposés', { politics: { side: 'left', intensity: 1 } }, { politics: { side: 'right', intensity: 1 } }, -1],
    ['bords opposés, un indifférent', { politics: { side: 'left', intensity: 0 } }, { politics: { side: 'right', intensity: 1 } }, 0],
    ['bord et centre', { politics: { side: 'left', intensity: 1 } }, { politics: { side: 'center', intensity: 1 } }, 0],
    ['même domaine', { occupation: 'Droit' }, { occupation: 'droit' }, 1],
    ['domaines différents', { occupation: 'droit' }, { occupation: 'arts' }, 0],
    ['classes sociales extrêmes', { socialClass: 1 }, { socialClass: 5 }, -1],
    ['aucune langue commune', { languages: ['fr'], age: 30 }, { languages: ['de'], age: 30 }, -1],
    ['langue commune, neutre', { languages: ['fr', 'de'] }, { languages: ['de'] }, 0],
    ['sexe ignoré par défaut', { sex: 'F' }, { sex: 'F' }, 0],
  ])('%s', (_, a, b, expected) => {
    expect(affinity(a, b).value).toBeCloseTo(expected);
  });

  it('compte le sexe si l’alternance est demandée', () => {
    expect(affinity({ sex: 'F' }, { sex: 'F' }, undefined, { alternateSex: true }).value).toBe(-1);
    expect(affinity({ sex: 'F' }, { sex: 'H' }, undefined, { alternateSex: true }).value).toBe(1);
  });

  it('fait la moyenne pondérée des critères renseignés', () => {
    // intérêts : 3 × 1, âge : 2 × (−1)
    const { value } = affinity({ interests: ['jazz'], age: 20 }, { interests: ['jazz'], age: 70 });
    expect(value).toBeCloseTo((3 - 2) / 5);
  });
});

describe('relation', () => {
  it('mélange relation et compatibilité selon la proximité', () => {
    expect(affinity({ age: 30 }, { age: 30 }, { closeness: 0.75, quality: -1 }).value).toBeCloseTo(-0.5);
  });

  it('ajoute les points communs à une bonne entente : être proches ne fait jamais baisser la note', () => {
    const at = (closeness: number, quality: number, gap: number) =>
      affinity({ age: 30 }, { age: 30 + gap }, { closeness, quality }).value;
    expect(at(1, 0.5, 2)).toBeCloseTo(0.95);
    expect(at(0.5, 0.5, 2)).toBeCloseTo(0.925);
    expect(at(0, 0.5, 2)).toBeCloseTo(0.9);
    expect(at(1, 0.5, 16)).toBeCloseTo(0.6);
    expect(at(1, 0.5, 20)).toBeCloseTo(0.5);
    for (const quality of [0.5, 1]) {
      for (const gap of [0, 5, 10, 20, 30, 40]) {
        const values = [0, 0.25, 0.5, 0.75, 1].map((c) => at(c, quality, gap));
        values.slice(1).forEach((v, i) => expect(v).toBeGreaterThanOrEqual(values[i]! - 1e-12));
      }
    }
  });

  it('n’efface pas un conflit entre personnes peu proches', () => {
    expect(affinity({}, {}, { closeness: 0.1, conflict: 0.9 }).value).toBeCloseTo(-0.9);
    expect(affinity({}, {}, { bringTogether: 0.5 }).value).toBeCloseTo(0.5);
  });

  it('reste dans [-1, 1]', () => {
    expect(affinity({}, {}, { closeness: 1, quality: -1, conflict: 1 }).value).toBe(-1);
    for (let seed = 0; seed < 50; seed++) {
      for (const x of buildModel(randomProblem(round(8), 8, seed)).affinity) {
        expect(Math.abs(x)).toBeLessThanOrEqual(1);
      }
    }
  });
});

it('explique une paire en français', () => {
  const guests = [{ id: 'a', name: 'Paul' }, { id: 'b', name: 'Léa' }];
  const pair = affinity({ interests: ['jazz', 'vin'], age: 20 }, { interests: ['jazz', 'vin'], age: 40 });
  expect(formatNeighbors({ a: 'a', b: 'b', affinity: pair.value, reasons: pair.reasons }, guests))
    .toBe('Paul et Léa : intérêts communs, +0,6');
  expect(formatNeighbors({ a: 'a', b: 'b', affinity: -0.01, reasons: [] }, guests))
    .toBe('Paul et Léa : aucun critère marquant, 0,0');
});
