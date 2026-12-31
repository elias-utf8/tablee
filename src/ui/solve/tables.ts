import * as actions from '../../state/actions.ts';
import { app } from '../../state/instance.ts';
import type { TableKind } from '../../state/model.ts';
import type { MenuItem } from '../kit/index.ts';
import { act } from './act.ts';

function addTable(kind: TableKind): void {
  const step = act('Ajouter une table', actions.addTable(kind), 'Table ajoutée. Glissez-la pour la déplacer ou la coller ailleurs.');
  if (!step.refused) app.selection.select({ kind: 'table', id: step.state.layout!.tables.at(-1)!.id });
}
export const TABLE_KINDS: readonly MenuItem[] = [
  { label: 'Rectangulaire', onSelect: () => addTable('rect') },
  { label: 'Carrée', onSelect: () => addTable('square') },
  { label: 'Ronde', onSelect: () => addTable('round') },
];
