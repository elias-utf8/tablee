import { expect, test } from 'vitest';
import { DEFAULT_SETTINGS, pairAffinity } from '../../src/affinity.ts';
import { KIN_ROLES } from '../../src/kin.ts';
import type { GuestEntry, Pair } from '../../src/state/model.ts';
import { findPeople } from '../../src/ui/inspector/picker.tsx';
import {
  affinityWord, detailsSummary, explain, guestSummary, linkKey, linkOptions, linkPatch, matches, needsSummary, pairSummary, qualityPatch, reversedBy, unmetText,
} from '../../src/ui/inspector/words.ts';

const person = (id: string, name: string, more: Partial<GuestEntry> = {}): GuestEntry => ({ id, name, ...more });
const zoe = person('z', 'Zoé', { sex: 'F', age: 62, interests: ['Jardinage', 'cuisine'] });
const ugo = person('u', 'Ugo', { sex: 'H', age: 20, interests: ['jardinage'] });
const why = (a: GuestEntry, b: GuestEntry, relation?: Pair) => {
  const { value, reasons } = pairAffinity(a, b, relation, DEFAULT_SETTINGS);
  return explain({ affinity: value, reasons }, a, b);
};

test('une phrase explique l\'entente, la cause principale d\'abord', () => {
  expect(why(zoe, ugo)).toBe("Un intérêt commun (jardinage), malgré un grand écart d'âge.");
  expect(why(zoe, person('x', 'Xavier'))).toBe('Vos informations ne les rapprochent ni ne les opposent.');
  expect(why(zoe, ugo, { a: 'z', b: 'u', type: 'family', role: 'parent', closeness: 1, quality: 1 })).toBe("Zoé est mère d'Ugo.");
  expect(why(person('a', 'Ada'), person('b', 'Bob'), { a: 'a', b: 'b', type: 'friend', closeness: 0.5, quality: 0.5, conflict: 1 }))
    .toBe('Un conflit entre eux, malgré leur lien.');
  expect(why(zoe, person('u', 'Ugo', { interests: ['cuisine'] }), { a: 'z', b: 'u', type: 'friend', closeness: 0.25, quality: 0.5 }))
    .toBe('Amis, avec un intérêt commun (cuisine).');
});

test('l\'entente se dit en quatre mots', () => {
  expect([0.9, 0.45, 0.2, 0, -0.04, -0.3].map(affinityWord)).toEqual(
    ['Bonne entente', 'Bonne entente', 'Entente correcte', 'Neutre', 'Neutre', 'Entente difficile']);
});

test('chaque lien se choisit une seule fois, et le couple vient en premier', () => {
  const groups = linkOptions(zoe, ugo, {});
  expect(groups[0]).toMatchObject({ group: 'Couple', options: [{ label: "femme d'Ugo" }, { label: 'en couple avec Ugo' }] });
  const keys = groups.flatMap((g) => g.options.map((o) => o.key));
  expect(new Set(keys).size).toBe(keys.length);
  for (const role of KIN_ROLES) expect(keys).toContain(role);
  for (const type of ['family', 'friend', 'colleague', 'other']) expect(keys).toContain(type);
  expect(keys).not.toContain('coparent');
  expect(linkOptions(zoe, ugo, { role: 'coparent' }).flatMap((g) => g.options.map((o) => o.key))).toContain('coparent');
  expect(linkKey({ type: 'romantic' })).toBe('partner');
});

test('un lien choisi compte aussitôt, sans écraser ce qui a été saisi', () => {
  const pair: Pair = { a: 'z', b: 'u' };
  expect(linkPatch(pair, { type: 'romantic', role: 'spouse' }, false)).toEqual({ type: 'romantic', role: 'spouse', closeness: 1, quality: 0.5 });
  expect(linkPatch({ ...pair, closeness: 0.25 }, { type: 'friend' }, false)).toEqual({ type: 'friend', role: undefined });
  // Deux parents d'un même enfant, supposés sans lien, dont on dit qu'ils sont mariés.
  expect(linkPatch({ ...pair, closeness: 0, quality: 0 }, { type: 'romantic', role: 'spouse' }, true)).toMatchObject({ closeness: 1 });
  expect(linkPatch(pair, undefined, false)).toEqual({ type: undefined, role: undefined });
  expect(qualityPatch(pair, -0.5, false)).toEqual({ quality: -0.5, closeness: 0.5 });
  expect(qualityPatch({ ...pair, closeness: 0 }, -0.5, false)).toEqual({ quality: -0.5 });
});

test('résumés courts', () => {
  expect(guestSummary({ ...zoe, extraversion: 0.25, notAtEnd: true, needs: ['hearing'] }, undefined))
    .toBe('62 ans, Jardinage, cuisine, plutôt réservée, jamais en bout, entend mal');
  expect(guestSummary(person('x', 'X'), undefined)).toBe('');
  expect(needsSummary({ ...zoe, needs: ['tableEnd', 'mobility'] })).toBe('accès facile');
  expect(detailsSummary({ ...zoe, occupation: 'santé', politics: { side: 'left', intensity: 1 } })).toBe('femme, santé, gauche');
  expect(pairSummary({ a: 'z', b: 'u', type: 'family', role: 'parent', rule: 'together' }, zoe, ugo)).toBe("Mère d'Ugo, toujours côte à côte");
  expect(pairSummary({ a: 'z', b: 'u', type: 'family', role: 'parent' }, ugo, zoe)).toBe('Fils de Zoé');
  expect(pairSummary({ a: 'z', b: 'u', type: 'romantic', role: 'spouse' }, zoe, ugo)).toBe('Mariés');
  expect(pairSummary({ a: 'z', b: 'u' }, zoe, ugo)).toBe('Lien à préciser');
});

test('un lien contraire aux âges est signalé', () => {
  expect(reversedBy({ a: 'u', b: 'z', role: 'parent' }, ugo, zoe)).toEqual({ older: ugo, younger: zoe });
  expect(reversedBy({ a: 'z', b: 'u', role: 'parent' }, zoe, ugo)).toBeUndefined();
  expect(reversedBy({ a: 'z', b: 'u', role: 'spouse' }, zoe, ugo)).toBeUndefined();
});

test('la recherche ignore accents et majuscules', () => {
  expect(matches('Hélène et Sofia Est mère', 'mere hel')).toBe(true);
  expect(matches('Hélène', 'heline')).toBe(false);
  const names = ['Annabelle', 'Marie-Anne', 'Joanna', 'Bruno'].map((name, i) => person(`g${i}`, name));
  expect(findPeople(names, 'ANN').map((g) => g.name)).toEqual(['Annabelle', 'Marie-Anne', 'Joanna']);
});

test('un besoin impossible dit quoi faire', () => {
  expect(unmetText({ guest: 'z', need: 'kitchen', unavailable: true }, zoe)).toContain('cochez « Près de la cuisine »');
  expect(unmetText({ guest: 'z', need: 'hearing', unavailable: false }, zoe)).toMatch(/^Zoé entend mal/);
});
