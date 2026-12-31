/** Lecture d'un nombre tapé à la française. `undefined` : champ vide. `NaN` : illisible. */
export function parseNumber(text: string): number | undefined {
  const clean = text.trim().replace(/[\s\u00a0\u202f]/g, '').replace(',', '.').replace('−', '-');
  if (clean === '') return undefined;
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(clean) ? Number(clean) : NaN;
}
export const formatNumber = (n: number) => String(n).replace('.', ',').replace('-', '−');

export function numberError(text: string, { min, max, integer }: { min?: number | undefined; max?: number | undefined; integer?: boolean | undefined }): string | undefined {
  const n = parseNumber(text);
  if (n === undefined) return undefined;
  const kind = integer ? 'un nombre entier' : 'un nombre';
  const range = min !== undefined && max !== undefined ? ` entre ${formatNumber(min)} et ${formatNumber(max)}`
    : min !== undefined ? ` d'au moins ${formatNumber(min)}` : max !== undefined ? ` d'au plus ${formatNumber(max)}` : '';
  const bad = Number.isNaN(n) || (integer && !Number.isInteger(n)) || (min !== undefined && n < min) || (max !== undefined && n > max);
  return bad ? `Indiquez ${kind}${range}.` : undefined;
}

export const parseList = (text: string) => text.split(',').map((x) => x.trim()).filter(Boolean);
/** Le texte tapé dit-il déjà cette liste ? Sinon, elle a changé ailleurs. */
export const saysList = (text: string, list: readonly string[]) => {
  const mine = parseList(text);
  return mine.length === list.length && mine.every((x, i) => x === list[i]);
};
