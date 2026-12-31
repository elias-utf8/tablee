/** Mesure la largeur d'un texte à une taille donnée, dans les unités du dessin. */
export type Measure = (text: string, size: number) => number;
export interface FittedText { lines: string[]; size: number }

const segmenter = new Intl.Segmenter('fr', { granularity: 'grapheme' });
/** Caractères tels qu'on les voit : un accent combiné ou un émoji composé ne se coupe pas. */
export const graphemes = (text: string): string[] => [...segmenter.segment(text)].map((s) => s.segment);

/** Estimation prudente, sans navigateur : pour les tests et pour l'image exportée. */
export const estimate: Measure = (text, size) => size * graphemes(text).reduce((sum, g) => {
  if (/^\p{Extended_Pictographic}/u.test(g)) return sum + 1.4;
  if (/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(g)) return sum + 1.05;
  if (/^[MWmw@]/.test(g)) return sum + 0.92;
  if (/^\p{Lu}/u.test(g)) return sum + 0.74;
  return sum + (/^[iljtfrI.,'’ -]/.test(g) ? 0.36 : 0.6);
}, 0);

let context: CanvasRenderingContext2D | null | undefined;
/** Mesure réelle avec la police de l'application. */
export const measureName: Measure = (text, size) => {
  if (context === undefined) {
    context = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  if (!context) return estimate(text, size);
  context.font = `550 ${size}px "Bricolage Grotesque Variable", system-ui, sans-serif`;
  return context.measureText(text).width;
};

function truncate(text: string, room: number, size: number, measure: Measure): string {
  if (measure(text, size) <= room) return text;
  const parts = graphemes(text);
  while (parts.length > 1 && measure(`${parts.join('').trimEnd()}…`, size) > room) parts.pop();
  return `${parts.join('').trimEnd()}…`;
}

/** Morceaux insécables : on peut aller à la ligne après une espace ou un trait d'union. */
const words = (text: string) => text.match(/[^\s-]+-?|-+/gu) ?? [text];

/**
 * Fait tenir un nom : une ligne, un peu plus petit, deux lignes équilibrées, puis
 * seulement des points de suspension.
 */
export function fitText(text: string, room: number, measure: Measure, sizes: readonly number[] = [14, 13.5, 13]): FittedText {
  const clean = text.trim().replace(/\s+/g, ' ');
  for (const size of sizes) if (measure(clean, size) <= room) return { lines: [clean], size };
  const size = sizes.at(-1)!;
  // Recoller les traits d'union à ce qui les précède, sans ajouter d'espace.
  const tokens: string[] = [];
  for (const chunk of clean.split(' ')) for (const [i, w] of words(chunk).entries()) tokens.push(i === 0 ? ` ${w}` : w);
  let best: [string, string] | undefined;
  let bestCost = Infinity;
  for (let i = 1; i < tokens.length; i++) {
    const [a, b] = [tokens.slice(0, i).join('').trim(), tokens.slice(i).join('').trim()];
    const [wa, wb] = [measure(a, size), measure(b, size)];
    const cost = Math.max(wa, wb) + 4 * Math.max(0, wa - room);
    if (cost < bestCost) { best = [a, b]; bestCost = cost; }
  }
  return { lines: (best ?? [clean]).map((l) => truncate(l, room, size, measure)), size };
}

/** Répartit un nom sur plusieurs lignes, sans rien perdre. Un mot trop long est coupé entre deux lettres. */
export function wrapText(text: string, room: number, measure: Measure, size: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const chunk of text.trim().split(/\s+/)) {
    for (const [i, w] of words(chunk).entries()) {
      const joined = line && i === 0 ? `${line} ${w}` : line + w;
      if (measure(joined, size) <= room) { line = joined; continue; }
      if (line) lines.push(line);
      line = '';
      for (const g of graphemes(w)) {
        if (line && measure(line + g, size) > room) { lines.push(line); line = ''; }
        line += g;
      }
    }
  }
  return line ? [...lines, line] : lines;
}
