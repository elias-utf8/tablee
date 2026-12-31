import { useStore } from '../../state/cell.ts';
import { tableSpec } from '../../state/derived.ts';
import { app } from '../../state/instance.ts';
import type { SolvingView } from '../../state/solving.ts';
import { IconButton, Menu, type MenuItem, type Theme } from '../kit/index.ts';
import { planSvg } from '../plan/index.ts';
import { nameIn } from '../solve/rules.ts';
import { download, useSlow } from './browser.ts';
import { exportDinner } from './files.tsx';
import { redo, undo } from './history.ts';
import { Logo } from './logo.tsx';

const { store, persistence } = app;

const THEMES: readonly (readonly [Theme, string])[] = [['system', 'Système'], ['light', 'Clair'], ['dark', 'Sombre']];

function exportImage(seats: readonly (string | null)[]): void {
  const state = store.get();
  download('plan-de-table.svg', 'image/svg+xml', planSvg(tableSpec(state), seats.map((id) => (id === null ? null : nameIn(state, id)))));
}

function Status({ busy }: { busy: boolean }) {
  const saved = useStore(persistence.status, (s) => s.kind === 'saved');
  const slow = useSlow(busy, 300);
  return <span class={`status${saved ? '' : ' unsaved'}`}>{slow ? 'Calcul…' : saved ? 'Enregistré' : 'Non enregistré'}</span>;
}

export interface TopBarProps {
  live: SolvingView;
  empty: boolean;
  /** Il n'y a pas de plan valable : l'exporter tromperait. */
  blocked: boolean;
  theme: Theme;
  showAll: boolean;
  onTheme: (theme: Theme) => void;
  onShowAll: () => void;
  onImport: () => void;
  onExample: () => void;
  onPrivacy: () => void;
  onClear: () => void;
}

export function TopBar({ live, empty, blocked, theme, showAll, onTheme, onShowAll, onImport, onExample, onPrivacy, onClear }: TopBarProps) {
  const labels = useStore(store.history);
  const { plan, provisional, needsUpdate } = live;
  const ready = plan !== undefined && !provisional && !blocked;
  const more: MenuItem[] = [
    { label: 'Importer une sauvegarde', icon: 'import', onSelect: onImport },
    { label: "Charger le repas d'exemple", icon: 'users', onSelect: onExample },
    ...(empty ? [] : [null, { label: 'Ententes et notes sur le plan', checked: showAll, onSelect: onShowAll }]),
    null, { heading: 'Apparence' },
    ...THEMES.map(([id, label]) => ({ label, radio: true, checked: theme === id, onSelect: () => onTheme(id) })),
    null, { label: 'Confidentialité', icon: 'info', onSelect: onPrivacy },
    ...(empty ? [] : [{ label: 'Tout effacer', icon: 'trash', danger: true, onSelect: onClear } as const]),
  ];
  return (
    <header class="top">
      <Logo />
      <h1>Tablée</h1>
      {!empty && <Status busy={live.phase === 'running'} />}
      {(!empty || labels.undo || labels.redo) && (
        <div class="top-history">
          <IconButton icon="undo" label={labels.undo ? `Annuler : ${labels.undo}` : 'Annuler'} aria-keyshortcuts="Control+Z" disabled={!labels.undo} onClick={undo} />
          <IconButton icon="redo" label={labels.redo ? `Rétablir : ${labels.redo}` : 'Rétablir'} aria-keyshortcuts="Control+Shift+Z" disabled={!labels.redo} onClick={redo} />
        </div>
      )}
      <Menu icon="more" label="Plus d'actions" variant="quiet" align="end" items={more} />
      {!empty && (
        <Menu variant={needsUpdate || blocked ? 'secondary' : 'primary'} caret align="end" items={[
          { label: 'Image du plan (SVG)', icon: 'image', hint: "Les tables et les noms, rien d'autre.", disabled: !ready, onSelect: () => { if (plan) exportImage(plan.seats); } },
          { label: 'Imprimer', icon: 'print', disabled: !ready, onSelect: () => window.print() },
          null,
          { label: 'Sauvegarde complète (JSON)', icon: 'export', hint: 'Contient tout ce que vous avez saisi, opinions comprises, sans chiffrement.', onSelect: exportDinner },
        ]}>Exporter</Menu>
      )}
    </header>
  );
}
