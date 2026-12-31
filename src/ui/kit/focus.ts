import { useLayoutEffect, useRef } from 'preact/hooks';

/**
 * Rend le focus à l'élément qui l'avait à l'ouverture, si rien d'autre ne l'a pris.
 * `inside` : le contenu qui disparaît.
 */
export function useFocusReturn(active: boolean, inside: { current: HTMLElement | null }): void {
  const opener = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (!active) return;
    const before = document.activeElement;
    const box = inside.current;
    if (!box?.contains(before)) opener.current = before;
    return () => {
      const now = document.activeElement;
      const lost = now === null || now === document.body || box?.contains(now) === true;
      const target = opener.current;
      if (lost && target instanceof HTMLElement && target.isConnected && target !== document.body) target.focus();
      else if (lost && target instanceof SVGElement && target.isConnected) target.focus();
    };
  }, [active]);
}

/** Flèches, Début et Fin dans un groupe à un seul arrêt de tabulation. */
export function step(key: string, index: number, count: number, axis: 'x' | 'y' | 'both' = 'both'): number | undefined {
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if ((axis !== 'y' && key === 'ArrowRight') || (axis !== 'x' && key === 'ArrowDown')) return (index + 1) % count;
  if ((axis !== 'y' && key === 'ArrowLeft') || (axis !== 'x' && key === 'ArrowUp')) return (index + count - 1) % count;
  return undefined;
}
