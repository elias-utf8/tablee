export type Theme = 'system' | 'light' | 'dark';
/** Applique l'apparence choisie. L'enregistrer revient à l'appelant. */
export function applyTheme(theme: Theme): void {
  if (theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}
