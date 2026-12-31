import './styles/index.css';
import { render } from 'preact';
import { applyTheme } from './ui/kit/theme.ts';
import { Crash } from './ui/shell/crash.tsx';
import { savedTheme } from './ui/shell/theme.ts';

const root = document.getElementById('app')!;
applyTheme(savedTheme());
// Chargée à part : une erreur dès l'ouverture laisse encore récupérer les données.
import('./ui/shell/index.tsx').then(({ App }) => render(<App />, root)).catch((error: unknown) => {
  console.error(error);
  render(<Crash />, root);
});
