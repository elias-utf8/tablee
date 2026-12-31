import { createRandom } from '../src/solver.ts';
import type { Guest, Need, Problem, Relation, TableSpec } from '../src/types.ts';

const INTERESTS = ['musique', 'sport', 'cuisine', 'cinéma', 'jeux', 'voyages'];
const NEEDS: Need[] = ['tableEnd', 'mobility', 'hearing', 'leftHanded', 'kitchen'];

export const round = (seats: number): TableSpec => ({ shape: 'round', seats });

/** Rectangle avec un bout occupé si le nombre de convives est impair. */
export function rect(n: number): TableSpec {
  const side = Math.floor(n / 2);
  return { shape: 'rect', top: side, bottom: side, left: 0, right: (n % 2) as 0 | 1 };
}

export const plainGuests = (n: number): Guest[] =>
  Array.from({ length: n }, (_, i) => ({ id: `g${i}`, name: `G${i}` }));

/** Problème aléatoire reproductible qui utilise tous les critères. */
export function randomProblem(table: TableSpec, n: number, seed: number, withNeeds = false): Problem {
  const random = createRandom(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const guests = plainGuests(n).map((g): Guest => ({
    ...g,
    age: 5 + Math.floor(random() * 80),
    interests: INTERESTS.filter(() => random() < 0.4),
    extraversion: random(),
    sex: pick(['F', 'H']),
    politics: { side: pick(['left', 'center', 'right'] as const), intensity: random() },
    socialClass: 1 + Math.floor(random() * 5),
    occupation: pick(['santé', 'droit', 'arts']),
    languages: random() < 0.1 ? ['en'] : ['fr', 'en'],
    needs: withNeeds && random() < 0.3 ? [pick(NEEDS)] : [],
  }));
  const relations: Relation[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (random() < 0.3) {
        relations.push({
          a: `g${i}`, b: `g${j}`, closeness: random(), quality: random() * 2 - 1,
          conflict: random() < 0.2 ? random() : 0,
        });
      }
    }
  }
  return { guests, relations, table, settings: { alternateSex: true } };
}
