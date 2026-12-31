import { Toaster } from '../kit/index.ts';
import { Boundary } from './crash.tsx';
import { Shell } from './shell.tsx';

export function App() {
  return <Boundary><Toaster /><Shell /></Boundary>;
}
