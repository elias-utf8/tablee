/** Petits outils de texte en français, partagés par le solveur et l'interface. */

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl
  ? new Intl.Segmenter('fr', { granularity: 'grapheme' }) : undefined;

/** Caractères tels qu'on les voit : un emoji composé ou une lettre accentuée compte pour un. */
export const graphemes = (text: string): string[] =>
  (segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text));

/** Raccourcit un nom à `max` caractères visibles, points de suspension compris. */
export function shorten(text: string, max = 11): string {
  if (text.length <= max) return text;
  const parts = graphemes(text);
  return parts.length > max ? `${parts.slice(0, max - 1).join('').trimEnd()}…` : text;
}

/** « 1 place », « 3 places », « aucune place ». */
export function count(n: number, one: string, many = `${one}s`, none?: string): string {
  return n === 0 && none !== undefined ? none : `${n} ${n >= 2 ? many : one}`;
}

/** « 7,03 », « −0,40 ». */
export const decimal = (x: number, digits = 2): string => {
  const text = Math.abs(x).toFixed(digits).replace('.', ',');
  return x < 0 && /[1-9]/.test(text) ? `−${text}` : text;
};
/** Note d'une entente, entre −1 et +1 : « +0,5 ». */
export const signed = (x: number): string => (Number(x.toFixed(1)) > 0 ? `+${decimal(x, 1)}` : decimal(x, 1));

/** Prénoms courants à « h » aspiré. Liste volontairement courte : les autres « h » sont tenus pour muets. */
const ASPIRATED = new Set([
  'habib', 'hafid', 'hakim', 'hamed', 'hamid', 'hamza', 'hanane', 'hans', 'harold', 'harry', 'hassan', 'heidi', 'helmut', 'hicham',
  'hind', 'hocine', 'holly', 'houria', 'houssem', 'howard',
]);

/** « d'Émile », « d'Yves », « d'Hugo », mais « de Yanis », « de Hassan » et « de Marc ». */
export function ofName(name: string): string {
  const plain = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const elided = /^(?:[aeiouhœæ]|y[^aeiouy])/.test(plain) && !ASPIRATED.has(/^\p{L}+/u.exec(plain)?.[0] ?? '');
  return elided ? `d'${name}` : `de ${name}`;
}
