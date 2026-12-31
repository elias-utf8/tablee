import * as actions from '../../state/actions.ts';
import { useStore } from '../../state/cell.ts';
import { app } from '../../state/instance.ts';
import type { Criterion } from '../../types.ts';
import { Button, Check, Panel, PanelSection, Slider } from '../kit/index.ts';
import { act } from '../solve/act.ts';

const { store } = app;

const CRITERIA: readonly (readonly [Criterion, string])[] = [
  ['interests', "Centres d'intérêt"], ['extraversion', 'Tempérament'], ['age', 'Âge'], ['politics', 'Bord politique'],
  ['occupation', 'Métier ou études'], ['socialClass', 'Milieu social'],
];
/** Mots de 0 à 5, par demi-point. */
const weightWord = (v: number) =>
  `${v === 0 ? 'Ignoré' : v < 1 ? 'Très peu' : v < 2 ? 'Un peu' : v < 3 ? 'Moyennement' : v < 4 ? 'Beaucoup' : 'Énormément'} · ${String(v).replace('.', ',')}`;

/** Ce qui compte pour rapprocher deux personnes. */
export function CriteriaPanel({ onClose }: { onClose: () => void }) {
  const weights = useStore(store, (s) => s.weights);
  const lambda = useStore(store, (s) => s.lambda);
  const alternateSex = useStore(store, (s) => s.alternateSex);
  const patch = (settings: actions.SettingsPatch, key?: string) =>
    app.report(store.dispatch('Modifier les critères', actions.patchSettings(settings), key));
  const weight = (criterion: Criterion, label: string) => (
    <Slider key={criterion} label={label} value={weights[criterion]} max={5} step={0.5} format={weightWord}
      onChange={(v) => patch({ weights: { ...store.get().weights, [criterion]: v } }, `weight:${criterion}`)} />
  );
  return (
    <Panel title="Critères de placement" subtitle="Un critère compte s'il est renseigné chez les deux voisins." onClose={onClose}>
      <PanelSection title="Importance">{CRITERIA.map(([c, label]) => weight(c, label))}</PanelSection>
      <PanelSection title="Alternance">
        <Check label="Alterner femmes et hommes" checked={alternateSex} onChange={(on) => patch({ alternateSex: on })} />
        {alternateSex && weight('sex', "Importance de l'alternance")}
      </PanelSection>
      <PanelSection title="Équité">
        <Slider label="Protéger la personne la moins bien placée" value={lambda} max={5} step={0.5} format={weightWord}
          onChange={(v) => patch({ lambda: v }, 'lambda')} />
        <p class="help">Plus cette valeur est haute, plus on évite de sacrifier quelqu'un, quitte à baisser l'ensemble.</p>
      </PanelSection>
      <PanelSection>
        <div>
          <Button onClick={() => act('Rétablir les critères', actions.resetSettings(), 'Valeurs de départ rétablies.')}>
            Rétablir les valeurs de départ
          </Button>
        </div>
      </PanelSection>
    </Panel>
  );
}
