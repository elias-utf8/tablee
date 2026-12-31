import { expect, it } from 'vitest';
import { formatNumber, numberError, parseList, parseNumber, saysList } from '../../src/ui/kit/number.ts';

it('lit les nombres tapés à la française', () => {
  expect(parseNumber(' 1 250,5 ')).toBe(1250.5);
  expect(parseNumber('−3')).toBe(-3);
  expect(parseNumber('')).toBeUndefined();
  expect(parseNumber('12 ans')).toBeNaN();
  expect(parseNumber(formatNumber(-0.5))).toBe(-0.5);
});
it('explique un refus', () => {
  expect(numberError('49', { min: 0, max: 150, integer: true })).toBeUndefined();
  expect(numberError('', { min: 0 })).toBeUndefined();
  expect(numberError('210', { min: 0, max: 150, integer: true })).toBe('Indiquez un nombre entier entre 0 et 150.');
  expect(numberError('4,5', { integer: true })).toBe('Indiquez un nombre entier.');
  expect(numberError('abc', { min: 1 })).toBe("Indiquez un nombre d'au moins 1.");
});
it('reconnaît une liste en cours de frappe', () => {
  expect(parseList('a, b,, ')).toEqual(['a', 'b']);
  expect(saysList('a, b,, ', ['a', 'b'])).toBe(true);
  expect(saysList('a', ['a', 'b'])).toBe(false);
});
