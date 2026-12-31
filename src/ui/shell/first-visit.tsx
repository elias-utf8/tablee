import { useMemo, useState } from 'preact/hooks';
import * as actions from '../../state/actions.ts';
import { emptyState, LIMITS, splitNames, tableSpec } from '../../state/model.ts';
import type { Plan } from '../../types.ts';
import { Button, TextInput } from '../kit/index.ts';
import { PlanView } from '../plan/index.ts';
import { act } from '../solve/act.ts';

/** L'aperçu montre toujours une vraie table, même avant le premier nom. */
const FEWEST = 6;

function Preview({ names, compact }: { names: string[]; compact: boolean }) {
  const { spec, plan, labels } = useMemo(() => {
    const guests = Array.from({ length: Math.max(FEWEST, names.length) }, (_, i) => ({ id: `g${i}`, name: names[i] ?? '' }));
    const seats = guests.map((g) => (g.name ? g.id : null));
    const drawn: Plan = { seats, score: 0, satisfaction: {}, neighbors: [], unmetNeeds: [] };
    return { spec: tableSpec({ ...emptyState(), guests }), plan: drawn, labels: new Map(guests.map((g) => [g.id, g.name])) };
  }, [names.join('\n')]);
  // Un dessin, pas une commande : la liste tapée dit déjà la même chose.
  return <div class="first-plan" inert aria-hidden="true"><PlanView spec={spec} plan={plan} names={labels} compact={compact} /></div>;
}

export function FirstVisit({ compact, onExample, onImport }: { compact: boolean; onExample: () => void; onImport: () => void }) {
  const [text, setText] = useState('');
  const names = splitNames(text);
  return (
    <main class="first">
      <form class="first-form" onSubmit={(e) => { e.preventDefault(); if (names.length > 0) act('Ajouter des invités', actions.addGuests(text)); }}>
        <h2>Qui vient dîner ?</h2>
        <p class="muted">Un prénom par ligne, ou une liste collée. Vous pourrez ensuite décrire les invités et leurs relations.</p>
        <TextInput label="Prénoms des invités" hideLabel multiline value={text} onChange={setText} placeholder={'Hélène\nBernard\nSofia'}
          error={names.length > LIMITS.guests ? `Un plan compte ${LIMITS.guests} invités au maximum.` : undefined} />
        <Button type="submit" variant="primary" disabled={names.length === 0}>
          {names.length > 1 ? `Placer ${names.length} invités` : 'Placer les invités'}
        </Button>
        <p class="first-links">
          <button type="button" class="link" onClick={onExample}>Voir un repas d'exemple</button>
          <button type="button" class="link" onClick={onImport}>Importer une sauvegarde</button>
        </p>
        <p class="muted small">Tout reste dans ce navigateur : rien n'est envoyé.</p>
      </form>
      <Preview names={names.slice(0, LIMITS.guests)} compact={compact} />
    </main>
  );
}
