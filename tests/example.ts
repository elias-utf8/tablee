import { emptyState, type AppState } from '../src/state/model.ts';

/** Petit repas des tests, à une seule table. Celui de l'application est `docs/exemple.json`. */
export const exampleState = (): AppState => ({
  ...emptyState(),
  guests: [
    { id: 'g1', name: 'Hélène', sex: 'F', age: 68, extraversion: 0.75, interests: ['jardinage', 'cuisine'], needs: ['tableEnd'] },
    { id: 'g2', name: 'Bernard', sex: 'H', age: 71, extraversion: 0.25, interests: ['histoire', 'jardinage'], needs: ['hearing'] },
    { id: 'g3', name: 'Sofia', sex: 'F', age: 41, extraversion: 1, interests: ['cinéma', 'cuisine'], occupation: 'santé' },
    { id: 'g4', name: 'Marc', sex: 'H', age: 44, extraversion: 0.5, interests: ['vélo', 'histoire'], occupation: 'droit' },
    { id: 'g5', name: 'Inès', sex: 'F', age: 9, extraversion: 0.5, interests: ['jeux'] },
    { id: 'g6', name: 'Tom', age: 34, extraversion: 0.25, interests: ['jeux', 'cinéma'], languages: ['français', 'anglais'] },
    { id: 'g7', name: 'Grace', age: 33, extraversion: 0.75, interests: ['vélo', 'cuisine'], languages: ['anglais'] },
    { id: 'g8', name: 'Yanis', age: 27, extraversion: 1, interests: ['cinéma', 'jeux'], occupation: 'droit' },
  ],
  pairs: [
    { a: 'g1', b: 'g2', type: 'romantic', closeness: 1, quality: 0.5 },
    { a: 'g3', b: 'g4', type: 'romantic', closeness: 1, quality: 0.5 },
    { a: 'g3', b: 'g5', type: 'family', role: 'parent', closeness: 1, quality: 1, rule: 'together' },
    { a: 'g1', b: 'g3', type: 'family', role: 'parent', closeness: 0.75, quality: 0.5 },
    { a: 'g4', b: 'g5', type: 'family', role: 'parent', closeness: 1, quality: 1 },
    { a: 'g6', b: 'g7', type: 'romantic', closeness: 1, quality: 1 },
    { a: 'g4', b: 'g8', type: 'colleague', closeness: 0.5, quality: -0.5, conflict: 0.6, rule: 'apart' },
  ],
});
