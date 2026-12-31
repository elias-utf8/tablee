import type { ComponentChildren } from 'preact';
import { useRef } from 'preact/hooks';
import { useStore } from '../../state/cell.ts';
import { capacity } from '../../state/derived.ts';
import { app } from '../../state/instance.ts';
import type { SolvingView } from '../../state/solving.ts';
import { count } from '../../text.ts';
import type { Constraint } from '../../types.ts';
import { Button, Menu } from '../kit/index.ts';
import { act, clearLocks } from './act.ts';
import { describeRule, enlarge, removeRule } from './rules.ts';
import { TABLE_KINDS } from './tables.ts';

const { store } = app;
const SHOWN = 5;

function Card({ title, text, children, actions }: {
  title: string; text?: string | undefined; children?: ComponentChildren; actions?: ComponentChildren;
}) {
  return (
    <section class="block-card floating" aria-label={title} data-toast-avoid>
      <h2 tabindex={-1}>{title}</h2>
      {text && <p class="muted">{text}</p>}
      {children}
      {actions && <div class="block-actions">{actions}</div>}
    </section>
  );
}

/** Ce qui empêche de placer tout le monde. */
export type Blocker = 'seats' | 'impossible' | 'undetermined' | 'error';
export function blockerOf(live: SolvingView, missing: number): Blocker | undefined {
  if (missing > 0) return 'seats';
  if (live.error) return 'error';
  return live.result === undefined || live.result.status === 'ok' ? undefined : live.result.status;
}

function Rules({ conflicts, message }: { conflicts: readonly Constraint[]; message: string }) {
  const state = useStore(store);
  const list = useRef<HTMLDivElement>(null);
  const remove = (c: Constraint) => {
    list.current?.closest('section')?.querySelector<HTMLElement>('h2')?.focus();
    act('Retirer une règle', removeRule(c), 'Règle retirée.');
  };
  const row = (c: Constraint, i: number) => {
    const text = describeRule(state, c);
    return <li key={i}><span>{text}</span><Button variant="quiet" aria-label={`Retirer : ${text}`} onClick={() => remove(c)}>Retirer</Button></li>;
  };
  const more = conflicts.length - SHOWN;
  // Le message général répète la liste ; les autres disent pourquoi.
  const why = message.includes(' ; ') || conflicts.length === 1 ? '' : `${message} `;
  return (
    <Card title={conflicts.length > 1 ? `Ces ${conflicts.length} règles ne peuvent pas aller ensemble` : 'Une règle est impossible à respecter'}
      text={`${why}Retirez une règle pour retrouver un plan.`}>
      <div class="rules" ref={list}>
        <ul>{conflicts.slice(0, SHOWN).map(row)}</ul>
        {more > 0 && (
          <details>
            <summary>{count(more, 'autre règle', 'autres règles')}</summary>
            <ul>{conflicts.slice(SHOWN).map((c, i) => row(c, SHOWN + i))}</ul>
          </details>
        )}
      </div>
    </Card>
  );
}

export function BlockCard({ blocker, live }: { blocker: Blocker; live: SolvingView }) {
  const state = useStore(store);
  const { result, error } = live;
  if (blocker === 'seats') {
    const { missing, seats } = capacity(state);
    return (
      <Card title={`Il manque ${count(missing, 'place')}`} text={`${count(state.guests.length, 'invité')} pour ${count(seats, 'place')}.`}
        actions={<>
          <Button variant="primary" onClick={() => act('Agrandir une table', enlarge(), 'Table agrandie.')}>Agrandir</Button>
          <Menu caret items={TABLE_KINDS}>Ajouter une table</Menu>
        </>} />
    );
  }
  if (blocker === 'error') {
    return <Card title="Le plan n'a pas pu être calculé" text={error?.message}
      actions={error?.kind === 'worker'
        ? <Button variant="primary" onClick={() => location.reload()}>Recharger la page</Button>
        : <Button onClick={() => app.solving.run()}>Réessayer</Button>} />;
  }
  if (result?.status === 'impossible') return <Rules conflicts={result.conflicts} message={result.message} />;
  const locks = state.locks.length;
  return (
    <Card title="Aucun plan trouvé dans le temps imparti"
      text="Les règles strictes sont nombreuses. Un plan existe peut-être : retirez-en quelques-unes dans les relations ou les fiches des invités."
      actions={locks > 0 && (
        <Button onClick={clearLocks}>
          {locks > 1 ? `Libérer les ${locks} places réservées` : 'Libérer la place réservée'}
        </Button>
      )} />
  );
}
