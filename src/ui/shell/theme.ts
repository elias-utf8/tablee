import { applyTheme, type Theme } from '../kit/theme.ts';

const LINKS = 'tablee-ententes';
/** Hors du préfixe « seat-m: », réservé au repas : l'apparence n'est ni une copie ni une donnée saisie. */
const KEY = 'seat-m-apparence';

export function savedTheme(): Theme {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch { return 'system'; }
}

export function chooseTheme(theme: Theme): void {
  applyTheme(theme);
  try {
    if (theme === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch { /* Le choix vaut alors pour cette visite. */ }
}

/** Toutes les ententes sont montrées, sauf choix contraire. */
export function savedLinks(): boolean {
  try { return localStorage.getItem(LINKS) !== 'non'; } catch { return true; }
}
export function chooseLinks(shown: boolean): void {
  try {
    if (shown) localStorage.removeItem(LINKS);
    else localStorage.setItem(LINKS, 'non');
  } catch { /* Le choix vaut alors pour cette visite. */ }
}
