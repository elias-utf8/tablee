// Galerie de développement : `npm run dev`, puis /gallery.html. Absente du site construit.
// Paramètres : ?cas=30 rectangle&seul&theme=dark&compact&liens&noms=longs
import '../../styles/index.css';
import { render } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { openSlots, snapTable } from '../../layout.ts';
import type { LayoutTable, NeighborExplanation, Plan, TableSpec } from '../../types.ts';
import { LinkKey, PlanView, planSvg } from '../plan/index.ts';
import {
  announce, applyTheme, Button, Check, Choice, Dialog, EmptyState, Icon, IconButton, ListInput, ListRow, Menu, Message, NumberInput,
  Panel, PanelSection, Segmented, Sheet, Slider, Stepper, TabPanel, Tabs, Tag, TextInput, toast, Toaster,
} from './index.ts';

const FIRST = ['Hélène', 'Bernard', 'Sofia', 'Marc', 'Yanis', 'Inès', 'Tom', 'Grace', 'Maximilien', 'Agathe', 'Marie-Christine', 'Renaud', 'Clémence', 'Oscar', 'Nadia', 'Lucien', 'Jeanne', 'Théo', 'Camille', 'Jean-Baptiste', 'Salomé', 'Victor', 'Aïcha', 'Paulin', 'Rose', 'Étienne', 'Manon', 'Gabriel', 'Louise', 'Ismaël'];
const LONG = ['Marie-Antoinette Joséphine', 'Anticonstitutionnellement', '👨‍👩‍👧‍👦 Famille Schwarzenberg', 'Jean de la Tour du Pin', 'Wilhelmina', 'Zoé'];
const rect = (id: string, across: number, down: number, x: number, y: number): LayoutTable => ({ id, name: `Table ${id}`, shape: 'rect', across, down, x, y });
const auto = (n: number): TableSpec => ({ shape: 'rect', top: Math.ceil((n - 2) / 2), bottom: Math.floor((n - 2) / 2), left: 1, right: 1 });
const CASES: Record<string, TableSpec> = {
  '8 rectangle': auto(8), '11 rectangle': auto(11), '30 rectangle': auto(30), '60 rectangle': auto(60),
  '8 ronde': { shape: 'round', seats: 8 }, '11 ronde': { shape: 'round', seats: 11 }, '30 ronde': { shape: 'round', seats: 30 }, '60 ronde': { shape: 'round', seats: 60 },
  T: { shape: 'layout', tables: [rect('1', 6, 1, 0, 0), rect('2', 1, 4, 0, 165)] },
  L: { shape: 'layout', tables: [rect('1', 5, 1, 0, 0), rect('2', 1, 4, -105, 165)] },
  U: { shape: 'layout', tables: [rect('1', 7, 1, 0, 0), rect('2', 1, 5, -165, 195), rect('3', 1, 5, 165, 195)] },
  mixte: { shape: 'layout', tables: [rect('1', 3, 1, 0, 0), { id: '2', name: 'Table 2', shape: 'round', seats: 5, x: 137.7, y: 0 }], closed: ['2:O2'] },
  salle: { shape: 'layout', tables: [0, 1, 2, 3, 4, 5].map((i): LayoutTable => ({ id: String(i + 1), name: `Table ${i + 1}`, shape: 'round', seats: 10, x: (i % 3) * 340, y: Math.floor(i / 3) * 340 })) },
};
const seatCount = (s: TableSpec) => (s.shape === 'layout' ? openSlots(s.tables, s.closed).length : s.shape === 'round' ? s.seats : s.top + s.bottom + s.left + s.right);
const VALUES = [0.5, 0.4, 0.9, -0.4, 0.2, 0.3, 1, 0, 0.6, 0.7, 0.3, 0];

function fakePlan(spec: TableSpec): Plan {
  const n = seatCount(spec);
  const free = spec.shape === 'layout' ? 1 : 0;
  const seats = Array.from({ length: n }, (_, i) => (i < n - free ? `g${i}` : null));
  const neighbors: NeighborExplanation[] = [];
  for (let i = 0; i < n - free; i++) {
    const j = (i + 1) % n;
    if (j < n - free && n > 1 && !(spec.shape === 'layout' && spec.tables.length === 6 && j % 10 === 0)) neighbors.push({ a: `g${i}`, b: `g${j}`, affinity: VALUES[i % VALUES.length]!, reasons: [] });
  }
  return { seats, score: 0, satisfaction: {}, neighbors, unmetNeeds: [] };
}
const query = new URLSearchParams(location.search);
applyTheme((query.get('theme') ?? 'system') as 'system');

const log = (text: string) => { (window as unknown as { journal: string[] }).journal.push(text); };
(window as unknown as { journal: string[] }).journal = [];

function PlanCase({ start, compact, all, long, dimmed }: { start: TableSpec; compact: boolean; all: boolean; long: boolean; dimmed: boolean }) {
  const [spec, setSpec] = useState(start);
  const [seat, setSeat] = useState<number>();
  const [table, setTable] = useState<string>();
  const plan = useMemo(() => fakePlan(spec), [spec]);
  const names = useMemo(() => new Map(Array.from({ length: 80 }, (_, i) => [`g${i}`, long ? LONG[i % LONG.length]! : FIRST[i % FIRST.length]! + (i >= FIRST.length ? ` ${1 + Math.floor(i / FIRST.length)}` : '')])), [long]);
  (window as unknown as { svg: string }).svg = planSvg(spec, plan.seats.map((id) => id && names.get(id)));
  return (
    <PlanView spec={spec} plan={plan} names={names} locks={[{ seat: 0, guest: 'g0' }]} accessibleSeats={[1]} kitchenSeats={[1, 2]}
      selectedSeat={seat} selectedTable={table} showAllLinks={all} dimmed={dimmed} compact={compact}
      onSelectSeat={(s) => { log(`place ${s}`); setSeat(s); setTable(undefined); }} onSelectTable={(t) => { log(`table ${t}`); setTable(t); setSeat(undefined); }}
      onMoveTable={(id, target, reach) => setSpec((s) => {
        if (s.shape !== 'layout') return s;
        const p = snapTable(s.tables, id, target, reach);
        log(`déplacer ${id} ${Math.round(p.x)} ${Math.round(p.y)}`);
        return { ...s, tables: s.tables.map((t) => (t.id === id ? { ...t, ...p } : t)) };
      })}
      onRestoreSeat={(slot) => { log(`remettre ${slot}`); setSpec((s) => (s.shape === 'layout' ? { ...s, closed: (s.closed ?? []).filter((c) => c !== slot) } : s)); }} />
  );
}

function Fields() {
  const [name, setName] = useState('Agathe');
  const [age, setAge] = useState<number | undefined>(49);
  const [likes, setLikes] = useState(['musique', 'randonnée']);
  const [temper, setTemper] = useState<number | undefined>(0.25);
  const [note, setNote] = useState('');
  const [weight, setWeight] = useState(1);
  const [seats, setSeats] = useState(5);
  const [on, setOn] = useState(true);
  return (
    <>
      <PanelSection title="Profil" action={<Button variant="quiet" onClick={() => { setLikes(['jeux']); setAge(30); }}>Changer d'ailleurs</Button>}>
        <TextInput inline label="Nom" value={name} onChange={setName} error={name.trim() ? undefined : 'Indiquez un nom.'} />
        <NumberInput inline label="Âge" value={age} min={0} max={150} onChange={setAge} />
        <ListInput inline label="Intérêts" value={likes} onChange={setLikes} placeholder="cuisine, vélo" />
        <Choice inline label="Tempérament" value={temper} options={[[0, 'Très réservé'], [0.25, 'Plutôt réservé'], [1, 'Très extraverti']]} empty="Non renseigné" onChange={setTemper} />
        <p class="small muted" id="etat">{JSON.stringify({ name, age, likes, temper })}</p>
      </PanelSection>
      <PanelSection title="Autres champs">
        <TextInput label="Ajouter des invités" hideLabel multiline value={note} onChange={setNote} placeholder="Ajouter un prénom ou une liste"
          onEnter={() => { announce(`${note} ajouté`); setNote(''); }}
          end={<IconButton icon="plus" label="Ajouter" disabled={!note.trim()} onClick={() => setNote('')} />} />
        <Stepper label="Places autour" value={seats} min={1} max={6} onChange={setSeats} />
        <Slider label="Centres d'intérêt" value={weight} max={3} onChange={setWeight} format={(v) => ['Ignoré', 'Un peu', 'Important', 'Essentiel'][v] ?? String(v)} />
        <Check label="Facile d'accès" checked={on} onChange={setOn} help="Pour quelqu'un qui se déplace difficilement." />
        <Check label="Près de la cuisine" checked={false} disabled onChange={() => {}} />
        <Choice label="Engagement" value={undefined} options={[[1, 'Modéré']]} empty="Indifférent" disabled onChange={() => {}} help="Choisissez d'abord un bord politique." />
      </PanelSection>
    </>
  );
}

function Kit() {
  const [plan, setPlan] = useState(1);
  const [tab, setTab] = useState<'guests' | 'pairs'>('guests');
  const [row, setRow] = useState(1);
  const [asked, setAsked] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 336px), 1fr))', gap: '24px', padding: '16px', alignItems: 'start' }}>
      <div style={{ display: 'grid', gap: '16px', justifyItems: 'start' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <Menu variant="primary" caret items={[
            { label: 'Image du plan (SVG)', icon: 'image', onSelect: () => log('svg') }, { label: 'Imprimer', icon: 'print', onSelect: () => window.print() }, null,
            { label: 'Sauvegarde complète (JSON)', icon: 'export', hint: 'Contient tout ce que vous avez saisi, opinions comprises, sans chiffrement.', onSelect: () => log('json') },
          ]}>Exporter</Menu>
          <Menu icon="more" label="Plus d'actions" variant="quiet" align="end" items={[
            { label: 'Afficher toutes les ententes', checked: all, onSelect: () => setAll(!all) }, null, { heading: 'Apparence' },
            { label: 'Système', checked: true, radio: true, onSelect: () => {} }, { label: 'Clair', checked: false, radio: true, onSelect: () => {} }, null,
            { label: 'Retourner la table', disabled: true, onSelect: () => log('interdit') },
            { label: 'Tout effacer', icon: 'trash', danger: true, onSelect: () => setAsked(true) },
          ]} />
          <IconButton icon="undo" label="Annuler" /><IconButton icon="redo" label="Rétablir" disabled />
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <Button variant="primary" busy={busy} onClick={() => { setBusy(true); setTimeout(() => setBusy(false), 1500); }}>{busy ? 'Calcul en cours' : 'Mettre à jour'}</Button>
          <Button icon="lock">Garder à cette place</Button><Button variant="quiet">Détail</Button><Button disabled>Indisponible</Button><Button variant="quiet" danger icon="trash">Supprimer</Button>
        </div>
        <Segmented label="Plans proposés" value={plan} options={[[1, 'Plan 1'], [2, 'Plan 2'], [3, 'Plan 3']]} onChange={setPlan} />
        <div style={{ display: 'flex', gap: '8px' }}><Tag>automatique</Tag><Tag onRemove={() => {}} removeLabel="Retirer Entend mal">Entend mal</Tag></div>
        <Message>Bernard entend mal et n'est pas au centre des conversations.</Message>
        <Message tone="bad" title="Il manque 2 places" action={<Button variant="quiet">Agrandir</Button>}>Une table peut accueillir plus de monde.</Message>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <Button onClick={() => toast({ text: '4 invités ont changé de voisins.', action: { label: 'Annuler', onSelect: () => log('annuler') } })}>Message avec action</Button>
          <Button onClick={() => toast({ text: 'Enregistré.' })}>Message bref</Button><Button onClick={() => setSheet(true)}>Feuille</Button>
        </div>
        <LinkKey />
        <EmptyState title="Qui vient dîner ?" actions={<Button variant="primary">Placer 8 invités</Button>}>Collez une liste de prénoms. Le reste est facultatif.</EmptyState>
      </div>
      <div class="floating"><Tabs name="listes" label="Listes" value={tab} tabs={[{ id: 'guests', label: 'Invités', count: 3 }, { id: 'pairs', label: 'Relations', count: 10 }]} onChange={setTab} />
        <TabPanel name="listes" tab={tab}><ul style={{ padding: '8px' }}>
          {['Hélène', 'Bernard', 'Wilhelmina Maximiliane Schwarzenberg'].map((n, i) => (
            <li key={n}><ListRow title={n} meta="68 ans, plutôt extravertie, jardinage, cuisine" selected={row === i} onSelect={() => setRow(i)}
              icon={i === 0 && <Icon name="lock" tone="brass" label="Place réservée" />} end={i === 1 && <IconButton icon="close" label={`Retirer ${n}`} />} /></li>
          ))}
        </ul></TabPanel>
      </div>
      <div class="floating"><Panel title="Agathe" subtitle="Place 10" onClose={() => log('fermer')} actions={<Menu icon="more" label="Actions sur Agathe" variant="quiet" align="end" items={[{ label: 'Retirer Agathe', danger: true, onSelect: () => {} }]} />}><Fields /></Panel></div>
      <Dialog open={asked} title="Tout effacer ?" onClose={() => setAsked(false)} actions={<><Button onClick={() => setAsked(false)}>Garder mes données</Button><Button variant="primary" danger onClick={() => { setAsked(false); toast({ text: 'Tout a été effacé.', action: { label: 'Annuler', onSelect: () => {} } }); }}>Tout effacer</Button></>}>Les invités, leurs relations et les places réservées seront supprimés de ce navigateur.</Dialog>
      {sheet && <Sheet label="Détails de Bernard" onClose={() => setSheet(false)}><Panel title="Bernard" subtitle="Place 3" onClose={() => setSheet(false)}><Fields /></Panel></Sheet>}
    </div>
  );
}

function Gallery() {
  const flag = (k: string) => query.has(k);
  const only = query.get('cas');
  const options = { compact: flag('compact'), all: flag('liens'), long: query.get('noms') === 'longs', dimmed: flag('pale') };
  if (only) return <div style={{ position: 'fixed', inset: '0' }}><PlanCase start={CASES[only]!} {...options} /></div>;
  if (flag('kit')) return <Kit />;
  return (
    <>
      <Kit />
      {Object.entries(CASES).map(([name, spec]) => (
        <section key={name} style={{ borderTop: '1px solid var(--line)', padding: '16px' }}>
          <h2><a href={`?cas=${encodeURIComponent(name)}`}>{name}</a></h2>
          <div style={{ height: '680px', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 390px', gap: '16px' }}>
            <PlanCase start={spec} {...options} /><PlanCase start={spec} {...options} compact />
          </div>
        </section>
      ))}
    </>
  );
}
render(<><Gallery /><Toaster /></>, document.getElementById('gallery')!);
