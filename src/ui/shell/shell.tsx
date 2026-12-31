import { useEffect, useRef, useState } from 'preact/hooks';
import { useStore } from '../../state/cell.ts';
import { capacity, pairEntries } from '../../state/derived.ts';
import { app } from '../../state/instance.ts';
import { CriteriaPanel } from '../criteria/index.tsx';
import { exampleState } from '../example.ts';
import { GuestsPanel } from '../guests/index.tsx';
import { Inspector } from '../inspector/index.tsx';
import { announce, Button, Icon, Sheet, TabPanel, Tabs, type IconName } from '../kit/index.ts';
import { RelationsPanel } from '../relations/index.tsx';
import { blockerOf } from '../solve/block-card.tsx';
import { PlanDetail } from '../solve/plan-detail.tsx';
import { useMedia } from './browser.ts';
import { Canvas } from './canvas.tsx';
import { ClearDialog, PrivacyDialog } from './dialogs.tsx';
import { useImport } from './files.tsx';
import { FirstVisit } from './first-visit.tsx';
import { onHistoryKey } from './history.ts';
import { startLinkNotices, startMessages } from './messages.ts';
import { SaveBanner } from './save-banner.tsx';
import { chooseLinks, chooseTheme, savedLinks, savedTheme } from './theme.ts';
import { TopBar } from './top-bar.tsx';

const { store, selection, solving } = app;
type List = 'guests' | 'pairs';
type Place = 'plan' | 'list' | 'criteria';

const isShown = (el: Element | null | undefined) => el != null && el !== document.body && el.getClientRects().length > 0;

export function Shell() {
  const live = useStore(solving);
  const picked = useStore(selection);
  const guests = useStore(store, (s) => s.guests.length);
  const pairs = useStore(store, (s) => pairEntries(s).length);
  const missing = useStore(store, (s) => capacity(s).missing);
  const phone = useMedia('(max-width: 719px)');

  const [list, setList] = useState<List>('guests');
  /** Sur téléphone : la liste à la place du plan. */
  const [listShown, setListShown] = useState(false);
  const [theme, setTheme] = useState(savedTheme);
  const [showAll, setShowAll] = useState(savedLinks);
  const [dialog, setDialog] = useState<'clear' | 'privacy'>();
  const [covered, setCovered] = useState(0);

  const empty = guests === 0;
  const blocker = blockerOf(live, missing);
  const open = !empty && picked.kind !== 'none';
  const close = () => selection.clear();

  useEffect(() => {
    const stops = [startMessages(), startLinkNotices()];
    return () => stops.forEach((stop) => stop());
  }, []);

  // Sur téléphone, une fiche ouverte depuis la liste montre le plan, puis y ramène quand on la ferme.
  const fromList = useRef(false);
  useEffect(() => {
    if (picked.kind !== 'none') {
      if (listShown) { fromList.current = true; setListShown(false); }
    } else if (fromList.current) { fromList.current = false; if (phone) setListShown(true); }
  }, [picked]);
  const goTo = (target: Place) => {
    fromList.current = false;
    setListShown(target === 'list');
    if (target === 'criteria') selection.select({ kind: 'criteria' });
    else close();
  };
  const startOver = () => goTo('plan');
  const importer = useImport(startOver);
  const loadExample = () => {
    store.replace("Charger le repas d'exemple", exampleState());
    startOver();
    if (!empty) app.offerUndo("Le repas d'exemple a remplacé le vôtre.");
  };

  // Quand ce qui avait le focus disparaît : aller dans le panneau ouvert, sinon à la liste ou au plan.
  // À l'ouverture d'un repas existant, rien n'a disparu : ne rien prendre.
  const opened = useRef(empty);
  useEffect(() => {
    if (!opened.current) { opened.current = true; return; }
    const timer = setTimeout(() => {
      if (isShown(document.activeElement) || document.querySelector('dialog[open]')) return;
      const places = open ? '.inspector h2, .sheet h2' : '.side [role=tab][aria-selected=true], .nav [aria-current], .first textarea';
      const target = [...document.querySelectorAll<HTMLElement>(places)].find(isShown);
      target?.focus({ preventScroll: true });
    }, 0);
    return () => clearTimeout(timer);
  }, [open, empty, listShown, blocker]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      onHistoryKey(e);
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Une seule zone d'annonce, celle du kit.
  const phase = useRef(live.phase);
  useEffect(() => {
    const done = phase.current === 'running' && live.phase === 'idle';
    phase.current = live.phase;
    if (done && !empty) announce(blocker ? document.querySelector('.block-card h2')?.textContent ?? '' : 'Plan à jour.');
  }, [live.phase]);

  const detail = picked.kind === 'detail' ? <PlanDetail live={live} onClose={close} />
    : picked.kind === 'criteria' ? <CriteriaPanel onClose={close} /> : <Inspector onClose={close} />;
  const place: Place = picked.kind === 'criteria' ? 'criteria' : listShown ? 'list' : 'plan';
  const nav = (id: Place, icon: IconName, label: string) => (
    <button type="button" aria-current={place === id ? 'page' : undefined} onClick={() => goTo(id)}><Icon name={icon} />{label}</button>
  );

  return (
    <div class={`shell${open ? ' has-panel' : ''}${listShown ? ' list-shown' : ''}`}>
      <TopBar live={live} empty={empty} blocked={blocker !== undefined} theme={theme} showAll={showAll}
        onTheme={(next) => { chooseTheme(next); setTheme(next); }} onShowAll={() => { chooseLinks(!showAll); setShowAll(!showAll); }}
        onImport={importer.open} onExample={loadExample} onPrivacy={() => setDialog('privacy')} onClear={() => setDialog('clear')} />
      <SaveBanner />
      {empty ? <FirstVisit compact={phone} onExample={loadExample} onImport={importer.open} /> : (
        <div class="body">
          <aside class="side" aria-label="Invités et relations">
            <Tabs name="lists" label="Listes" value={list} onChange={setList}
              tabs={[{ id: 'guests', label: 'Invités', count: guests }, { id: 'pairs', label: 'Relations', count: pairs }]} />
            <TabPanel name="lists" tab={list}>{list === 'guests' ? <GuestsPanel /> : <RelationsPanel />}</TabPanel>
            <div class="side-foot">
              <Button variant="quiet" wide icon="sliders" aria-pressed={picked.kind === 'criteria'}
                onClick={() => (picked.kind === 'criteria' ? close() : selection.select({ kind: 'criteria' }))}>Critères de placement</Button>
            </div>
          </aside>
          <Canvas live={live} picked={picked} blocker={blocker} phone={phone} showAll={showAll} sheet={phone && open} covered={covered} />
          {open && !phone && <aside class="inspector" aria-label="Détails">{detail}</aside>}
          {open && phone && <Sheet label="Détails" onClose={close} onResize={setCovered}>{detail}</Sheet>}
        </div>
      )}
      {!empty && phone && (
        <nav class="nav" aria-label="Navigation" data-toast-avoid>
          {nav('plan', 'table', 'Plan')}{nav('list', 'users', 'Invités')}{nav('criteria', 'sliders', 'Critères')}
        </nav>
      )}
      {importer.element}
      <ClearDialog open={dialog === 'clear'} onClose={() => setDialog(undefined)} />
      <PrivacyDialog open={dialog === 'privacy'} onClose={() => setDialog(undefined)} />
    </div>
  );
}
