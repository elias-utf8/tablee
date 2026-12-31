import { describe, expect, it } from 'vitest';
import { planSvg } from '../../src/ui/plan/plan-svg.ts';
import { estimate, fitText, graphemes, wrapText } from '../../src/ui/plan/text.ts';
import { auto, LAYOUTS } from './fixtures.ts';

/** Une unité par caractère visible : les attentes se lisent directement. */
const unit = (text: string) => graphemes(text).length;

describe('noms', () => {
  it('garde une ligne quand le nom tient', () => {
    expect(fitText('  Agathe ', 11, unit)).toEqual({ lines: ['Agathe'], size: 14 });
  });
  it('coupe à l’espace ou au trait d’union, en équilibrant', () => {
    expect(fitText('Marie-Christine', 11, unit).lines).toEqual(['Marie-', 'Christine']);
    expect(fitText('Jean de la Tour', 11, unit).lines).toEqual(['Jean de', 'la Tour']);
  });
  it('ne coupe ni un émoji composé ni un accent combiné', () => {
    const family = '👨‍👩‍👧‍👦';
    const [line] = fitText(family.repeat(9), 5, unit).lines;
    expect(line).toBe(`${family.repeat(4)}…`);
    const accent = 'e\u0301';
    expect(fitText(accent.repeat(9), 5, unit).lines).toEqual([`${accent.repeat(4)}…`]);
  });
  it('répartit un nom sans rien perdre', () => {
    const name = 'Marie-Antoinette Joséphine Anticonstitutionnellement';
    const lines = wrapText(name, 12, unit, 13);
    expect(lines.every((l) => unit(l) <= 12)).toBe(true);
    expect(lines.join('').replaceAll(' ', '')).toBe(name.replaceAll(' ', ''));
  });
});

describe('image exportée', () => {
  it('ne contient que le cadre, les tables et les noms', () => {
    const svg = planSvg({ shape: 'round', seats: 3 }, ['Ana', null, 'Tom & <Léa>']);
    expect(svg.match(/<circle/g)).toHaveLength(1);
    expect(svg.match(/<text/g)).toHaveLength(2);
    expect(svg).toContain('>Ana</text>');
    expect(svg).toContain('>Tom &amp; &lt;Léa&gt;</text>');
    expect(svg).not.toMatch(/class=|style|var\(|<path|score/);
  });
  it.each([['ronde', { shape: 'round', seats: 4 }], ['rectangle', auto(8)], ['T', LAYOUTS.T!]] as const)('%s : garde les noms longs entiers et lisibles', (_, spec) => {
    const names = ['Marie-Antoinette Joséphine de Montmorency', 'B', 'Anticonstitutionnellement-Très-Long Nom Composé', 'D'];
    const svg = planSvg(spec, names);
    const drawn = [...svg.matchAll(/font-size="([\d.]+)"[^>]*>([^<]*)</g)].filter((m) => !m[2]!.startsWith('Table'));
    expect(Math.min(...drawn.map((m) => Number(m[1])))).toBeGreaterThanOrEqual(13);
    const all = drawn.map((m) => m[2]).join('').replaceAll(' ', '');
    for (const n of names) expect(all).toContain(n.replaceAll(' ', ''));
    expect(svg).not.toContain('…');
  });
  it('nomme les tables s’il y en a plusieurs', () => {
    const tables = [
      { id: 'a', name: 'Salon', shape: 'rect', across: 1, down: 0, x: 0, y: 0 },
      { id: 'b', name: 'Enfants', shape: 'round', seats: 2, x: 300, y: 0 },
    ] as const;
    expect(planSvg({ shape: 'layout', tables: [...tables] }, ['A', 'B', 'C', 'D'])).toMatch(/>Salon<[^]*>Enfants</);
    expect(planSvg({ shape: 'layout', tables: [tables[0]] }, ['A', 'B'])).not.toContain('Salon');
  });
  it('reste lisible sur une feuille, même à 60', () => {
    const svg = planSvg(auto(60), Array.from({ length: 60 }, (_, i) => `Invité ${i + 1}`));
    const [, , w, h] = /viewBox="([^"]+)"/.exec(svg)![1]!.split(' ').map(Number) as [number, number, number, number];
    const scale = Math.max(Math.min(1030 / w, 700 / h), Math.min(700 / w, 1030 / h));
    expect(13 * scale).toBeGreaterThan(8);
  });
  it('garde le texte dans le cadre', () => {
    const svg = planSvg(auto(4), ['Wilhelmina Maximiliane Schwarzenberg', 'B', 'C', 'D']);
    const [x, , width] = /viewBox="([^"]+)"/.exec(svg)![1]!.split(' ').map(Number) as [number, number, number];
    for (const m of svg.matchAll(/<text x="([-\d.]+)"[^>]*font-size="([\d.]+)"[^>]*>([^<]*)</g)) {
      const half = estimate(m[3]!, Number(m[2])) / 2;
      expect(Number(m[1]) - half).toBeGreaterThan(x + 5);
      expect(Number(m[1]) + half).toBeLessThan(x + width - 5);
    }
  });
});
