import { app } from '../../state/instance.ts';
import type { SolvingView } from '../../state/solving.ts';
import { count, decimal } from '../../text.ts';
import { Button, Segmented } from '../kit/index.ts';
import { areAlike, concerns } from './words.ts';

/** Plans proposés, posés au bas du plan. */
export function Dock({ live, detailOpen, onDetail }: { live: SolvingView; detailOpen: boolean; onDetail: () => void }) {
  const { plan, plans, planIndex, needsUpdate, provisional } = live;
  // Pendant un report, les ententes ne sont pas encore connues.
  if (!plan || (provisional && !needsUpdate)) return null;
  const issues = concerns(plan);
  const text = areAlike(plans) ? 'Ces plans se valent' : issues > 0 ? `${count(issues, 'point')} à surveiller` : 'Détail';
  return (
    <div class="dock floating" data-toast-avoid>
      {plans.length > 1 && <Segmented label="Plans proposés" value={planIndex} onChange={(i) => app.solving.choosePlan(i)}
        options={plans.map((p, i) => [i, `Plan ${i + 1}`, areAlike(plans) || provisional ? undefined : decimal(p.score)] as const)} />}
      {needsUpdate
        ? <Button variant="primary" onClick={() => app.solving.run()}>Mettre à jour</Button>
        : <Button variant="quiet" aria-expanded={detailOpen} onClick={onDetail}>{text}</Button>}
    </div>
  );
}
