import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRandom, solve } from '../src/solver.ts';
import * as actions from '../src/state/actions.ts';
import { createApp } from '../src/state/app.ts';
import { newLinks, pairEntries, solvingKey, toProblem } from '../src/state/derived.ts';
import { createHistory, HISTORY_LIMIT, MERGE_MS, push, redo, undo } from '../src/state/history.ts';
import { AUTO_TABLE, emptyState, LIMITS, seatIds, splitNames, type AppState } from '../src/state/model.ts';
import { parseDinner, parseState } from '../src/state/parse.ts';
import { selectedSeat } from '../src/state/selection.ts';
import { createStore } from '../src/state/store.ts';
import { ofName, shorten } from '../src/text.ts';
import type { LayoutTable } from '../src/types.ts';
import { exampleState } from '../src/ui/example.ts';
import { FakeStorage, manualSolver, quickSolver, resultFor } from './state-helpers.ts';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const guests = (n: number) => Array.from({ length: n }, (_, i) => `P${i}`).join('\n');
const start = (n: number): AppState => actions.addGuests(guests(n))(emptyState()).state;
const apply = (s: AppState, ...list: actions.Action[]) => list.reduce((x, action) => action(x).state, s);
const reload = (s: AppState) => parseState(JSON.stringify(s));
const files = import.meta.glob<string>('./fixtures/*.json', { query: '?raw', import: 'default', eager: true });
const fixture = (name: string) => files[`./fixtures/${name}.json`]!;

describe('textes', () => {
  it('ne coupe pas un caractère composé', () => {
    expect(shorten('Jean-Baptiste')).toBe('Jean-Bapti…');
    expect(shorten('👨‍👩‍👧‍👦 Martin', 9)).toBe('👨‍👩‍👧‍👦 Martin');
    expect(shorten('👨‍👩‍👧‍👦👨‍👩‍👧‍👦👨‍👩‍👧‍👦👨‍👩‍👧‍👦', 3)).toBe('👨‍👩‍👧‍👦👨‍👩‍👧‍👦…');
    expect(shorten('e\u0301e\u0301e\u0301e\u0301', 3)).toBe('e\u0301e\u0301…');
  });
  it('élide devant une voyelle, et devant « y » seulement si une consonne suit', () => {
    expect(['Émile', 'Yves', 'Hélène', 'Yanis', 'Marc', 'Œdipe'].map(ofName))
      .toEqual(["d'Émile", "d'Yves", "d'Hélène", 'de Yanis', 'de Marc', "d'Œdipe"]);
    expect(['Hugo', 'Hector', 'Hassan', 'hans Müller', 'Hansel', 'Ève'].map(ofName))
      .toEqual(["d'Hugo", "d'Hector", 'de Hassan', 'de hans Müller', "d'Hansel", "d'Ève"]);
  });
  it('découpe une liste par lignes, ou par virgules sur une seule ligne', () => {
    expect(splitNames('Dupont, Jean\r\nMartin, Zoé\n')).toEqual(['Dupont, Jean', 'Martin, Zoé']);
    expect(splitNames('Ana, Bob; Cléo\n')).toEqual(['Ana', 'Bob', 'Cléo']);
    expect(splitNames(' \n ')).toEqual([]);
  });
});

describe('actions', () => {
  it('ne réutilise jamais un identifiant, même après « Annuler » ou un rechargement', () => {
    const store = createStore(start(3));
    store.dispatch('', actions.removeGuest('g3'));
    store.dispatch('', actions.addGuests('Nina'));
    expect(store.get().guests.at(-1)).toMatchObject({ id: 'g4', name: 'Nina' });
    store.undo();
    store.dispatch('', actions.addGuests('Tom'));
    expect(store.get().guests.at(-1)!.id).toBe('g5');
    store.dispatch('', actions.removeGuest('g5'));
    expect(apply(reload(store.get()), actions.addGuests('Lou')).guests.at(-1)!.id).toBe('g6');

    let s = apply(start(3), actions.addTable('rect'), actions.removeTable('t2'), actions.addTable('round'));
    expect(s.layout!.tables.map((t) => t.id)).toEqual(['t1', 't3']);
    s = apply(s, actions.singleTable(), actions.addTable('rect'));
    expect(s.layout!.tables.map((t) => [t.id, t.name])).toEqual([['t4', 'Table 1'], ['t5', 'Table 2']]);
  });

  it('applique les limites', () => {
    const full = actions.addGuests(guests(LIMITS.guests + 2))(emptyState());
    expect(full.state.guests).toHaveLength(LIMITS.guests);
    expect(full.refused).toMatch(/^2 noms n'ont pas été ajoutés/);
    expect(actions.addGuests('X')(full.state).refused).toMatch(/^1 nom n'a pas été ajouté/);
    let s = start(4);
    for (let i = 0; i < LIMITS.tables + 3; i++) s = apply(s, actions.addTable('square'));
    expect(s.layout!.tables).toHaveLength(LIMITS.tables);
    expect(actions.addTable('square')(s).refused).toMatch(/20 tables/);
    const t = s.layout!.tables[0]!;
    for (const size of [{ across: 0, down: 0 }, { across: LIMITS.side + 1 }, { across: 1.5 }, { across: NaN }]) {
      const step = actions.resizeTable({ ...t, ...size } as LayoutTable)(s);
      expect(step.refused).toBeTruthy();
      expect(step.state).toBe(s);
    }
    expect(actions.moveTable('t1', { x: NaN, y: 0 })(s).refused).toBeTruthy();
  });

  it('garde au moins une place par table', () => {
    let s = apply(start(1), actions.addTable('square'));
    for (const id of seatIds(s)) s = apply(s, actions.toggleSlot(id));
    expect(new Set(seatIds(s).map((id) => id.split(':')[0]))).toEqual(new Set(['t1', 't2']));
    expect(actions.toggleSlot(seatIds(s)[0]!)(s).refused).toMatch(/au moins une/);
  });

  it.each(['rect', 'round'] as const)('ajoute une table à une très grande table (%s)', (shape) => {
    const s = apply({ ...start(150), shape }, actions.setLock(0, 'g1'), actions.setLock(149, 'g2'), actions.addTable('round'));
    expect(s.locks.some((l) => l.guest === 'g1' && l.seat === 0)).toBe(true);
    expect(reload(s)).toEqual(s);
  });

  it('dit quels verrous et repères sont perdus', () => {
    const s = apply(exampleState(), actions.setLock(3, 'g1'), actions.setLock(0, 'g2'), actions.markSeat('kitchenSeats', 3, true));
    const step = actions.addTable('rect')(s);
    expect(step.lost).toEqual({ locks: [{ guest: 'g1', seat: 3 }], accessibleSeats: [], kitchenSeats: [3] });
    expect(step.state.locks).toEqual([{ guest: 'g2', seat: 0 }]);
    expect(actions.describeLost(step)).toBe('Place réservée effacée : Hélène. 1 repère de place effacé.');
    expect(actions.setShape('round')(s).lost.locks).toHaveLength(2);
    // La première table garde ses places quand on revient à une seule table.
    expect(actions.singleTable()(step.state)).toMatchObject({ lost: { locks: [] }, state: { locks: [{ guest: 'g2', seat: 0 }] } });
  });

  it.each([['rect', 2], ['rect', 1], ['rect', 0], ['round', 0]] as const)('la table unique garde ses réservations quand un invité arrive ou part (%s, %i)', (shape, ends) => {
    for (let n = 3; n <= 12; n++) {
      let s: AppState = { ...start(n), shape, ends };
      s = apply(s, ...s.guests.map((g, i) => actions.setLock(i, g.id)), actions.markSeat('kitchenSeats', 0, true));
      const slotOf = (x: AppState) => new Map(x.locks.map((l) => [l.guest, seatIds(x)[l.seat]]));
      const before = slotOf(s);
      const added = actions.addGuests('Zoé')(s);
      expect(added.lost.locks).toEqual([]);
      expect(slotOf(added.state)).toEqual(before);
      expect(reload(added.state)).toEqual(added.state);
      // Une place de moins : au plus une autre réservation disparaît, et elle est signalée.
      const removed = actions.removeGuest('g1')(s);
      expect(removed.lost.locks.length).toBeLessThanOrEqual(1);
      expect(removed.state.locks).toHaveLength(n - 1 - removed.lost.locks.length);
      for (const [guest, slot] of slotOf(removed.state)) expect(before.get(guest)).toBe(slot);
      expect(actions.describeLost(removed) !== undefined).toBe(removed.lost.locks.length + removed.lost.kitchenSeats.length > 0);
    }
  });

  it('fige et libère un plan entier', () => {
    const s = apply(start(3), actions.freezePlan(['g2', null, 'g1']));
    expect(s.locks).toEqual([{ guest: 'g2', seat: 0 }, { guest: 'g1', seat: 2 }]);
    expect(actions.clearLocks()(s).state.locks).toEqual([]);
  });

  it('refuse les références et les valeurs impossibles', () => {
    const s = exampleState();
    expect(actions.patchPair({ a: 'g1', b: 'g99' })(s)).toMatchObject({ state: s, refused: expect.any(String) });
    expect(actions.patchGuest('g1', { age: 200 })(s)).toMatchObject({ state: s, refused: expect.stringContaining('âge') });
    expect(actions.patchGuest('g1', { age: undefined })(s).state.guests[0]).not.toHaveProperty('age');
    const ghost = actions.raw((x) => ({ ...x, pairs: [{ a: 'g1', b: 'g99' }, ...x.pairs] }))(s);
    expect(ghost.state.pairs).toHaveLength(s.pairs.length);
  });

  it('distingue deux tables de même nom', () => {
    let s = apply({ ...start(6), shape: 'round' }, actions.addTable('round'));
    s = apply(s, actions.resizeTable({ ...s.layout!.tables[0]!, seats: 3 } as LayoutTable), actions.moveTable('t2', { x: 900, y: 0 }),
      actions.renameTable('t1', 'Famille'), actions.renameTable('t2', 'Famille'));
    s = apply(s, ...s.guests.map((g, i) => actions.patchGuest(g.id, { table: i < 3 ? 't1' : 't2' })));
    expect(solve(toProblem(s)).status).toBe('ok');
    s = apply(s, actions.patchGuest('g4', { table: 't1' }));
    expect(solve(toProblem(s))).toMatchObject({ message: "4 personnes doivent être à « Famille », qui n'a que 3 places." });
  });
});

describe('historique', () => {
  it('annule, rétablit, se limite et oublie la suite après une nouvelle étape', () => {
    let h = createHistory(0);
    for (let i = 1; i <= HISTORY_LIMIT + 20; i++) h = push(h, i, `${i}`);
    expect(h.past).toHaveLength(HISTORY_LIMIT);
    h = undo(undo(h));
    expect(h.present).toBe(HISTORY_LIMIT + 18);
    expect(redo(h).present).toBe(HISTORY_LIMIT + 19);
    h = push(h, -1, 'autre');
    expect(redo(h)).toBe(h);
  });

  it('réunit une saisie rapprochée de même clé', () => {
    const store = createStore(exampleState());
    const type = (name: string, key = 'g1:name') => store.dispatch('Renommer', actions.patchGuest('g1', { name }), key);
    type('H'); type('He'); type('Hel');
    store.undo();
    expect(store.get().guests[0]!.name).toBe('Hélène');
    type('A');
    vi.advanceTimersByTime(MERGE_MS);
    type('Al');
    store.undo();
    expect(store.get().guests[0]!.name).toBe('A');
  });

  it('ne garde ni une action sans effet, ni la graine', () => {
    const store = createStore(exampleState());
    store.dispatch('Rien', actions.patchGuest('g1', { name: 'Hélène' }));
    store.setSeed(7);
    expect(store.history.get().undo).toBeUndefined();
    store.dispatch('Retirer', actions.removeGuest('g8'));
    store.setSeed(9);
    expect(store.undo()).toBe('Retirer');
    expect(store.get()).toMatchObject({ seed: 9 });
    expect(store.get().guests).toHaveLength(8);
    expect(store.redo()).toBe('Retirer');
    expect(store.redo()).toBeUndefined();
  });
});

describe('lecture', () => {
  it.each(['v1-exemple', 'v1-sans-liens-deduits', 'v1-plusieurs-tables', 'v1-vingt-et-une-tables'])('relit sans réparation : %s', (name) => {
    const json = fixture(name);
    expect(parseDinner(json)).toEqual({ state: { useDerived: true, ...JSON.parse(json) }, repairs: [] });
  });

  it('les places numérotées d’un ancien fichier gardent leur sens', () => {
    const state = parseState(fixture('v1-exemple'));
    expect(state.locks).toEqual([{ guest: 'g2', seat: 3 }]);
    expect(seatIds(state)[3]).toBe('rect:R0');
    const { state: more } = actions.addGuests('Zoé, Léo')(state);
    expect(seatIds(more)[more.locks[0]!.seat]).toBe('rect:R0');
    const several = parseState(fixture('v1-plusieurs-tables'));
    expect(several.locks.map((l) => seatIds(several)[l.seat])).toEqual(['t1:T2']);
  });

  it('ne retire que les morceaux invalides', () => {
    const s = JSON.parse(fixture('v1-plusieurs-tables'));
    s.guests[2].age = -4;
    s.guests[3].id = 'g1';
    s.guests.push(12, { id: 'g20' });
    s.pairs.push({ a: 'g1', b: 'g99' }, { a: 'g2', b: 'g1' });
    s.locks.push({ guest: 'g1', seat: 500 });
    s.layout.tables[2] = { ...s.layout.tables[2], across: 0, down: 0 };
    s.lambda = null;
    const { state, repairs } = parseDinner(JSON.stringify(s));
    expect(repairs.length).toBeGreaterThanOrEqual(8);
    expect(state.guests).toHaveLength(9);
    expect(state.guests[2]).toMatchObject({ name: 'Sofia', occupation: 'santé' });
    expect(state.guests[3]).toMatchObject({ id: 'g21', name: 'Marc' });
    expect(state.layout!.tables).toHaveLength(3);
    expect(reload(state)).toEqual(state);
  });

  it('refuse ce qui n’a rien d’un repas ou vient d’une version future', () => {
    for (const json of ['', '{}', '[]', 'null', '{"guests":3}', JSON.stringify({ ...exampleState(), version: 2 })]) {
      expect(() => parseDinner(json)).toThrow(/Fichier illisible/);
    }
  });
});

const SIDES = ['left', 'center', 'right'] as const;
it('toute suite d’actions survit à un enregistrement', () => {
  for (let seed = 1; seed <= 250; seed++) {
    const random = createRandom(seed);
    const int = (n: number) => Math.floor(random() * n);
    const one = <T>(list: readonly T[]): T => list[int(list.length)]!;
    // Une partie des essais commence près des limites.
    const store = createStore(start(seed % 25 === 0 ? 190 : 1 + int(9)));
    if (seed % 10 === 0) for (let i = 0; i < 18; i++) store.dispatch('', actions.addTable(one(['rect', 'square', 'round'] as const)));
    for (let k = 0; k < 40; k++) {
      const s = store.get();
      const g = one(s.guests)?.id ?? 'g0';
      const other = one(s.guests)?.id ?? 'g0';
      const t = s.layout ? one(s.layout.tables) : undefined;
      const seat = int(seatIds(s).length + 1);
      const action = one<() => actions.Action>([
        () => actions.addGuests(one(['Zoé', '🎉 Léo, Yves', guests(12), ' ', 'Dupont, Jean\nÉmile'])),
        () => actions.removeGuest(g),
        () => actions.patchGuest(g, { age: one([undefined, 0, 33, 151, NaN]), extraversion: random(), politics: { side: one(SIDES), intensity: random() } }),
        () => actions.patchGuest(g, { notAtEnd: one([true, undefined]), needs: one([[], ['tableEnd'], ['kitchen', 'hearing']]), table: t?.id }),
        () => actions.patchPair({ a: g, b: other }, { type: 'family', role: one(['parent', 'sibling', 'uncle', undefined] as const), rule: one(['together', 'apart', undefined] as const), quality: one([-1, 0.5, 2]) }),
        () => actions.removePair(g, other),
        () => actions.setLock(seat, one([g, undefined])),
        () => actions.markSeat(one(['accessibleSeats', 'kitchenSeats'] as const), seat, random() < 0.7),
        () => actions.setShape(one(['rect', 'round'] as const), one([0, 1, 2, undefined] as const)),
        () => actions.addTable(one(['rect', 'square', 'round'] as const)),
        () => actions.addTable('round'),
        () => actions.moveTable(t?.id ?? 't1', { x: int(1200) - 600 + random(), y: int(900) - 450 }, one([undefined, 0])),
        () => actions.resizeTable(t?.shape === 'round' ? { ...t, seats: int(63), turned: random() < 0.5 }
          : { ...(t ?? { id: 't1', name: '', x: 0, y: 0 }), shape: 'rect', across: int(33), down: int(4) } as LayoutTable),
        () => actions.resizeTable({ id: t?.id ?? 't1', name: 'X', x: t?.x ?? 0, y: t?.y ?? 0, shape: 'rect', across: 0, down: int(2) }),
        () => actions.renameTable(t?.id ?? 't1', one(['', 'Famille', '👨‍👩‍👧'])),
        () => actions.removeTable(t?.id ?? 't1'),
        () => actions.toggleSlot(one(s.layout?.closed ?? []) ?? seatIds(s)[seat] ?? 't1:T0'),
        () => actions.toggleSlot(seatIds(s)[seat] ?? 't1:T0'),
        () => actions.singleTable(),
        () => actions.patchSettings({ lambda: one([0, 2.5, -1, NaN]), alternateSex: random() < 0.5 }),
        () => actions.resetSettings(),
        () => actions.raw((x) => ({ ...x, pairs: [{ a: g, b: other }, ...x.pairs] })),
      ])();
      const move = int(8);
      if (move === 0) store.undo();
      else if (move === 1) store.redo();
      else store.dispatch('', action);
      const now = store.get();
      expect(reload(now), `graine ${seed}, étape ${k}`).toEqual(now);
      expect(solvingKey(reload(now))).toBe(solvingKey(now));
      expect(now.guests.length).toBeLessThanOrEqual(LIMITS.guests);
      expect(now.layout?.tables.length ?? 1).toBeLessThanOrEqual(LIMITS.tables);
      const ids = seatIds(now);
      for (const x of now.layout?.tables ?? []) expect(ids.some((id) => id.startsWith(`${x.id}:`))).toBe(true);
    }
  }
}, 60_000);

describe('enregistrement', () => {
  const open = (storage: Storage | undefined) => {
    const events = new EventTarget();
    const { solver, calls } = manualSolver();
    return { events, calls, ...createApp({ storage, events, solver }) };
  };
  const saved = (json: string) => { const s = new FakeStorage(); s.data.set('seat-m', json); return s; };
  const add = actions.addGuests('Zoé');

  it('enregistre chaque modification au format exporté', () => {
    const storage = new FakeStorage();
    const { store } = open(storage);
    store.dispatch('', add);
    expect(parseState(storage.getItem('seat-m')!)).toEqual(store.get());
    expect(open(storage).store.get()).toEqual(store.get());
  });

  it('n’écrase jamais des données illisibles sans accord', () => {
    const storage = saved('{cassé');
    const { store, persistence } = open(storage);
    expect(persistence.status.get()).toEqual({ kind: 'blocked', reason: 'unreadable', raw: '{cassé' });
    store.dispatch('', add);
    expect(storage.getItem('seat-m')).toBe('{cassé');
    storage.refuses = (key) => key !== 'seat-m';
    expect(persistence.overwrite()).toBe(false);
    expect(storage.getItem('seat-m')).toBe('{cassé');
    storage.refuses = () => false;
    expect(persistence.overwrite()).toBe(true);
    expect(persistence.backups()).toEqual([{ key: 'seat-m:copie-1', raw: '{cassé' }]);
    expect(persistence.status.get().kind).toBe('saved');
    expect(parseState(storage.getItem('seat-m')!)).toEqual(store.get());
  });

  it('copie l’original avant d’enregistrer une version réparée, sinon ne l’enregistre pas', () => {
    const json = JSON.stringify({ ...exampleState(), lambda: 'x' });
    const ok = saved(json);
    const first = open(ok);
    expect(first.persistence.loaded.repairs).toHaveLength(1);
    first.store.dispatch('', add);
    expect(ok.getItem('seat-m:copie-1')).toBe(json);
    expect(parseState(ok.getItem('seat-m')!)).toEqual(first.store.get());

    const full = saved(json);
    full.refuses = (key) => key !== 'seat-m';
    const second = open(full);
    second.store.dispatch('', add);
    expect(second.persistence.status.get()).toMatchObject({ kind: 'blocked', reason: 'repaired' });
    expect(full.getItem('seat-m')).toBe(json);
  });

  it('ouvre une ancienne sauvegarde même si le stockage est plein', () => {
    const storage = saved(fixture('v1-sans-liens-deduits'));
    storage.refuses = () => true;
    const { store, persistence } = open(storage);
    expect(store.get().guests).toHaveLength(8);
    store.dispatch('', add);
    expect(persistence.status.get().kind).toBe('failed');
    storage.refuses = () => false;
    store.dispatch('', add);
    expect(persistence.status.get().kind).toBe('saved');
  });

  it('fonctionne sans stockage, en le signalant', () => {
    const { store, persistence } = open(undefined);
    store.dispatch('', add);
    expect(persistence.status.get().kind).toBe('failed');
    expect(persistence.eraseAll()).toBe(false);
  });

  it('efface toutes ses clés et rien d’autre, et peut encore annuler', () => {
    const storage = saved(JSON.stringify(exampleState()));
    for (const key of ['seat-m:avant-liens', 'seat-m:illisible', 'seat-m:plan', 'seat-maker', 'autre']) storage.data.set(key, 'Hélène');
    const { store, persistence } = open(storage);
    expect(persistence.eraseAll()).toBe(true);
    expect([...storage.data.keys()]).toEqual(['seat-maker', 'autre']);
    expect(store.get().guests).toEqual([]);
    expect(open(storage).store.get()).toEqual(emptyState());
    store.undo();
    expect(store.get().guests).toHaveLength(8);
    expect(parseState(storage.getItem('seat-m')!).guests).toHaveLength(8);
  });

  it('deux onglets se suivent, et un conflit attend une décision', () => {
    const storage = saved(JSON.stringify(exampleState()));
    const [a, b] = [open(storage), open(storage)];
    a.store.dispatch('', actions.addGuests('OngletA'));
    storage.tell(b.events);
    expect(b.store.get()).toEqual(a.store.get());
    expect(b.persistence.status.get().kind).toBe('saved');
    b.store.dispatch('', actions.addGuests('OngletB'));
    // A écrit avant d'avoir été prévenu.
    a.store.dispatch('', actions.addGuests('Retard'));
    expect(a.persistence.status.get().kind).toBe('conflict');
    expect(storage.getItem('seat-m')).toContain('OngletB');
    storage.tell(a.events);
    expect(a.persistence.status.get().kind).toBe('conflict');
    expect(a.persistence.takeOther()).toBe(true);
    expect(a.store.get()).toEqual(b.store.get());
    a.store.undo();
    expect(a.store.get().guests.at(-1)!.name).toBe('Retard');
    expect(a.persistence.status.get().kind).toBe('saved');
  });

  it('garder sa version copie celle de l’autre onglet', () => {
    const storage = saved(JSON.stringify(exampleState()));
    const [a, b] = [open(storage), open(storage)];
    b.store.dispatch('', actions.addGuests('OngletB'));
    a.store.dispatch('', actions.addGuests('OngletA'));
    expect(a.persistence.overwrite()).toBe(true);
    expect(storage.getItem('seat-m')).toContain('OngletA');
    expect(a.persistence.backups()[0]!.raw).toContain('OngletB');
  });

  it('suit un effacement fait dans un autre onglet', () => {
    const storage = saved(JSON.stringify(exampleState()));
    const [a, b] = [open(storage), open(storage)];
    a.persistence.eraseAll();
    storage.tell(b.events);
    expect(b.store.get().guests).toEqual([]);
    expect(storage.data.size).toBe(0);
  });
});

describe('calcul', () => {
  const open = (options: { auto?: boolean; storage?: FakeStorage } = {}) => {
    const { solver, calls } = manualSolver();
    const storage = options.storage ?? new FakeStorage();
    if (!storage.getItem('seat-m')) storage.data.set('seat-m', JSON.stringify(exampleState()));
    const app = createApp({ storage, solver, auto: options.auto ?? false });
    const answer = (score: number, plans?: number) => { const c = calls.at(-1)!; c.reply(resultFor(c.problem, score, plans)); };
    return { ...app, calls, storage, answer };
  };

  it('calcule sur demande et signale un plan dépassé', () => {
    const { store, solving, calls, answer } = open();
    expect(calls).toHaveLength(0);
    solving.run();
    expect(solving.get().phase).toBe('running');
    answer(5);
    expect(solving.get()).toMatchObject({ phase: 'idle', stale: false, canRetry: true, plan: { score: 5 } });
    store.dispatch('', actions.patchGuest('g1', { age: 20 }));
    expect(solving.get()).toMatchObject({ stale: true, canRetry: false, plan: { score: 5 } });
    store.undo();
    expect(solving.get().stale).toBe(false);
    store.dispatch('', actions.addGuests('Zoé'));
    // Le plan précédent reste à l'écran, la personne ajoutée n'a pas encore de place.
    expect(solving.get()).toMatchObject({ provisional: true, stale: true, needsUpdate: true, result: undefined });
    expect(solving.get().plan!.seats.filter((id) => id === null)).toHaveLength(1);
    store.undo();
    expect(solving.get()).toMatchObject({ provisional: false, stale: false });
    expect(calls).toHaveLength(1);
  });

  it('ignore une réponse abandonnée', () => {
    const { store, solving, calls } = open();
    solving.run();
    store.dispatch('', actions.removeGuest('g8'));
    expect(calls[0]!.stopped).toBe(true);
    solving.run();
    calls[0]!.reply(resultFor(calls[0]!.problem, 99));
    expect(solving.get()).toMatchObject({ phase: 'running', result: undefined });
    calls[1]!.reply(resultFor(calls[1]!.problem, 1));
    expect(solving.get().plan!.score).toBe(1);
  });

  it('en mode automatique, attend une pause et ne calcule que le dernier état', () => {
    const { store, solving, calls, answer } = open({ auto: true });
    expect(calls).toHaveLength(1);
    for (const age of [20, 21, 22]) { store.dispatch('', actions.patchGuest('g1', { age }), 'g1:age'); vi.advanceTimersByTime(500); }
    expect(calls[0]!.stopped).toBe(true);
    expect(solving.get().phase).toBe('waiting');
    vi.advanceTimersByTime(99);
    expect(calls).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.problem.guests[0]!.age).toBe(22);
    answer(3);
    vi.advanceTimersByTime(5000);
    expect(calls).toHaveLength(2);
    // Une case cochée ou un choix dans une liste n'attend pas.
    store.dispatch('', actions.patchGuest('g1', { needs: ['kitchen'] }));
    expect(calls).toHaveLength(3);
    answer(3);
    solving.setAuto(false);
    store.dispatch('', actions.patchGuest('g1', { age: 9 }));
    vi.advanceTimersByTime(5000);
    expect(calls).toHaveLength(3);
    expect(solving.get().needsUpdate).toBe(true);
  });

  it('un essai refusé ne remplace jamais le plan, même après rechargement', async () => {
    const { store, solving, answer, calls, storage } = open();
    solving.run();
    answer(5, 3);
    solving.choosePlan(2);
    const refused = solving.retry();
    expect(calls.at(-1)!.problem.settings!.seed).toBe(2);
    answer(4);
    expect(await refused).toBe('same');
    expect(solving.get()).toMatchObject({ planIndex: 2, plans: { length: 3 } });
    expect(store.get().seed).toBe(1);
    expect(store.history.get().undo).toBeUndefined();

    const again = open({ storage });
    expect(again.solving.get()).toMatchObject({ planIndex: 2, stale: false });
    const better = again.solving.retry();
    expect(again.calls.at(-1)!.problem.settings!.seed).toBe(3);
    again.answer(6);
    expect(await better).toBe('better');
    expect(again.solving.get()).toMatchObject({ planIndex: 0, plan: { score: 6 } });
    expect(again.store.get().seed).toBe(3);
    expect(open({ storage }).solving.get().plan!.score).toBe(6);
  });

  it('ne rend pas un plan enregistré incohérent', () => {
    const { storage, solving, answer } = open();
    solving.run();
    answer(5);
    const good = JSON.parse(storage.getItem('seat-m:plan')!);
    for (const bad of ['{', 'null', JSON.stringify({ ...good, result: { status: 'ok', plans: [{ seats: ['g1'] }] } }), JSON.stringify({ ...good, seating: 'x' })]) {
      storage.data.set('seat-m:plan', bad);
      expect(open({ storage }).solving.get().result).toBeUndefined();
    }
  });

  it('signale un calcul qui ne démarre pas, puis permet de réessayer', async () => {
    const { solving, calls, answer } = open({ auto: true });
    calls[0]!.reply({ crashed: true });
    expect(solving.get()).toMatchObject({ phase: 'idle', needsUpdate: true, error: { kind: 'worker' } });
    vi.advanceTimersByTime(5000);
    expect(calls).toHaveLength(1);
    solving.run();
    answer(2);
    expect(solving.get().error).toBeUndefined();
    const retry = solving.retry();
    calls.at(-1)!.reply({ crashed: true });
    expect(await retry).toBe('failed');
    expect(solving.get().plan!.score).toBe(2);
  });
});

describe('calcul automatique et plan affiché', () => {
  const open = (state = exampleState(), storage = new FakeStorage()) => {
    if (!storage.getItem('seat-m')) storage.data.set('seat-m', JSON.stringify(state));
    const { solver, problems } = quickSolver();
    const app = createApp({ storage, solver });
    vi.advanceTimersByTime(50);
    return { ...app, problems, storage };
  };
  const around = (app: ReturnType<typeof open>) => app.solving.get().plan!.seats;

  it('réserver à quelqu’un sa propre place ne déplace personne et propose encore trois plans', () => {
    const app = open();
    const before = app.solving.get().plan!;
    const same = { stale: false, needsUpdate: false, plan: { seats: before.seats, score: before.score } };
    before.seats.forEach((guest, seat) => {
      app.store.dispatch('Réserver', actions.setLock(seat, guest!));
      expect(app.solving.get()).toMatchObject(same);
      vi.advanceTimersByTime(60);
      const { plans, planIndex, phase } = app.solving.get();
      expect(phase).toBe('idle');
      expect(app.solving.get()).toMatchObject(same);
      expect(plans[planIndex]!.seats).toEqual(before.seats);
      expect(plans.every((p) => app.store.get().locks.every((l) => p.seats[l.seat] === l.guest))).toBe(true);
      expect(plans.map((p) => p.score)).toEqual(plans.map((p) => p.score).sort((x, y) => y - x));
      if (seat < 3) expect(plans).toHaveLength(3);
    });
    expect(app.solving.get().plans).toHaveLength(1);
    expect(app.notices.get()).toEqual([]);
    const count = app.problems.length;
    const again = open(undefined, app.storage);
    expect(solvingKey(again.store.get())).toBe(solvingKey(app.store.get()));
    expect(app.problems).toHaveLength(count);
    expect(again.problems).toHaveLength(0);
    expect(again.solving.get().stale).toBe(false);
  });

  it('recalcule un plan noté avec une ancienne règle, en partant de lui', () => {
    const first = open();
    const old = JSON.parse(first.storage.getItem('seat-m:plan')!);
    delete old.formula;
    old.result.plans = old.result.plans.map(({ across: _, ...p }: { across?: unknown }) => ({ ...p, score: 99 }));
    first.storage.data.set('seat-m:plan', JSON.stringify(old));
    const { solver, problems } = quickSolver();
    const again = createApp({ storage: first.storage, solver });
    expect(again.solving.get().stale).toBe(true);
    vi.advanceTimersByTime(60);
    expect(problems).toHaveLength(1);
    expect(problems[0]!.start).toEqual(around(first));
    const { plan, stale } = again.solving.get();
    expect(stale).toBe(false);
    expect(plan!.score).toBeLessThan(99);
    expect(plan!.across!.length).toBeGreaterThan(0);
    expect(parseState(first.storage.getItem('seat-m')!)).toEqual(first.store.get());
  });

  it('corriger un nom met les raisons à jour sans recalculer', () => {
    const app = open();
    app.store.dispatch('', actions.patchPair({ a: 'g1', b: 'g3' }, { rule: 'together' }));
    vi.advanceTimersByTime(50);
    const count = app.problems.length;
    app.store.dispatch('', actions.patchGuest('g1', { name: 'Odile' }), 'g1:name');
    vi.advanceTimersByTime(2000);
    expect(app.problems).toHaveLength(count);
    expect(app.solving.get().stale).toBe(false);
    expect(JSON.stringify(app.solving.get().plan)).toContain('Odile est mère de Sofia');
    expect(JSON.stringify(app.solving.get().plan)).not.toContain('Hélène');
  });

  it('part du plan affiché, sauf pour chercher un meilleur plan', async () => {
    const app = open();
    const seats = around(app);
    app.store.dispatch('', actions.patchGuest('g1', { age: 30 }));
    expect(app.problems.at(-1)!.start).toEqual(seats);
    vi.advanceTimersByTime(50);
    app.store.dispatch('', actions.addGuests('Zoé'));
    const start = app.problems.at(-1)!.start!;
    expect([...start].sort()).toEqual(app.store.get().guests.map((g) => g.id).sort());
    vi.advanceTimersByTime(50);
    const retry = app.solving.retry();
    expect(app.problems.at(-1)!.start).toBeUndefined();
    vi.advanceTimersByTime(50);
    await retry;
    // Réserver une place occupée par un autre : les deux échangent leur place au départ.
    const [a, b] = around(app) as string[];
    app.store.dispatch('', actions.setLock(0, b!));
    expect(app.problems.at(-1)!.start!.slice(0, 2)).toEqual([b, a]);
  });

  it('ne remplace pas un plan 2 ou 3 choisi, et propose de mettre à jour', () => {
    const app = open();
    app.solving.choosePlan(1);
    const seats = around(app);
    const count = app.problems.length;
    app.store.dispatch('', actions.patchGuest('g1', { age: 30 }));
    vi.advanceTimersByTime(5000);
    expect(app.problems).toHaveLength(count);
    expect(app.solving.get()).toMatchObject({ needsUpdate: true, stale: true, planIndex: 1, plan: { seats } });
    app.solving.run();
    vi.advanceTimersByTime(50);
    expect(app.problems.at(-1)!.start).toEqual(seats);
    expect(app.solving.get()).toMatchObject({ needsUpdate: false, stale: false, planIndex: 0 });
    app.store.undo();
    expect(app.solving.get()).toMatchObject({ planIndex: 1, stale: false, plan: { seats } });
    app.solving.choosePlan(0);
    app.store.dispatch('', actions.patchGuest('g1', { age: 31 }));
    expect(app.solving.get().phase).toBe('running');
  });

  it('compte les invités dont les voisins ont changé, et « Annuler » rend le résultat affiché', () => {
    const app = open();
    const before = app.solving.get();
    const { a, b } = before.plan!.neighbors.find((n) => ![n.a, n.b].includes('g5'))!;
    app.store.dispatch('Séparer', actions.patchPair({ a, b }, { rule: 'apart' }));
    app.offerUndo('Séparés.');
    vi.advanceTimersByTime(50);
    const { change } = app.solving.get();
    expect(change).toMatchObject({ reason: 'auto', quiet: false });
    expect(change!.moved.length).toBeGreaterThan(1);
    expect(app.notices.get().map((n) => n.text)).toEqual([`Séparés. ${change!.moved.length} invités ont changé de voisins.`]);
    const count = app.problems.length;
    app.notices.get()[0]!.action!.run();
    expect(app.solving.get()).toMatchObject({ plans: before.plans, planIndex: before.planIndex, stale: false });
    expect(app.problems).toHaveLength(count);
    expect(app.notices.get()).toEqual([]);
  });

  it('« Annuler » rend aussi le plan resté à l’écran pendant un calcul interrompu', () => {
    const app = open();
    const seats = around(app);
    app.store.dispatch('', actions.patchGuest('g1', { age: 30 }));
    app.store.dispatch('', actions.setLock(0, seats[4]!));
    vi.advanceTimersByTime(50);
    expect(around(app)).not.toEqual(seats);
    app.store.undo();
    expect(around(app)).toEqual(seats);
    vi.advanceTimersByTime(50);
    expect(app.notices.get().filter((n) => n.text.includes('voisins'))).toEqual([]);
  });

  it('garde le dernier plan quand les règles deviennent impossibles, puis repart de lui', () => {
    const app = open();
    for (const id of ['g1', 'g2', 'g4']) app.store.dispatch('', actions.patchPair({ a: 'g3', b: id }, { rule: 'together' }));
    vi.advanceTimersByTime(50);
    expect(app.solving.get()).toMatchObject({ result: { status: 'impossible' }, stale: true, needsUpdate: false, provisional: false });
    expect(app.solving.get().plan!.seats.filter(Boolean)).toHaveLength(8);
    expect(open(undefined, app.storage).solving.get()).toMatchObject({ result: { status: 'impossible' }, plan: { seats: expect.any(Array) } });
    for (const id of ['g1', 'g2']) app.store.dispatch('', actions.patchPair({ a: 'g3', b: id }, { rule: undefined }));
    expect(app.problems.at(-1)!.start).toBeDefined();
    vi.advanceTimersByTime(50);
    expect(app.solving.get()).toMatchObject({ result: { status: 'ok' }, stale: false });
  });

  it('ajouter une table garde le plan à l’écran', () => {
    const app = open();
    app.store.dispatch('', actions.addTable('rect'));
    expect(app.solving.get()).toMatchObject({ provisional: true, plan: { neighbors: [] } });
    expect(around(app).filter(Boolean).length).toBeGreaterThanOrEqual(7);
    vi.advanceTimersByTime(50);
    expect(app.solving.get()).toMatchObject({ provisional: false, stale: false });
  });

  it('ne confond pas les invités d’un autre repas', () => {
    const app = open();
    app.store.replace('Importer', { ...exampleState(), guests: exampleState().guests.map((g) => ({ ...g, name: `Autre ${g.id}`, age: 50 })) });
    expect(app.solving.get().plan).toBeUndefined();
    expect(app.problems.at(-1)!.start).toBeUndefined();
    vi.advanceTimersByTime(50);
    expect(app.notices.get()).toEqual([]);
  });
});

describe('sélection et messages', () => {
  it('oublie ce qui a disparu', () => {
    const { store, selection } = createApp();
    store.replace('', exampleState());
    selection.select({ kind: 'seat', slot: seatIds(store.get())[2]! });
    expect(selectedSeat(store.get(), selection.get())).toBe(2);
    store.dispatch('', actions.patchGuest('g1', { name: 'Ana' }));
    expect(selection.get().kind).toBe('seat');
    store.dispatch('', actions.addGuests('Zoé'));
    expect(selectedSeat(store.get(), selection.get())).toBe(2);
    store.dispatch('', actions.setShape('round'));
    expect(selection.get().kind).toBe('none');
    selection.select({ kind: 'guest', id: 'inconnu' });
    expect(selection.get().kind).toBe('none');
  });

  it('garde une relation, le détail ou les critères choisis', () => {
    const { store, selection } = createApp();
    store.replace('', exampleState());
    // La relation n'a pas besoin d'exister, les deux personnes si.
    selection.select({ kind: 'pair', a: 'g2', b: 'g7' });
    store.dispatch('', actions.patchGuest('g2', { name: 'Ana' }));
    expect(selection.get()).toEqual({ kind: 'pair', a: 'g2', b: 'g7' });
    store.dispatch('', actions.removeGuest('g7'));
    expect(selection.get().kind).toBe('none');
    for (const [a, b] of [['g1', 'g1'], ['g1', 'inconnu']] as const) {
      selection.select({ kind: 'pair', a, b });
      expect(selection.get().kind).toBe('none');
    }
    for (const kind of ['detail', 'criteria'] as const) {
      selection.select({ kind });
      store.dispatch('', actions.addGuests('Zoé'));
      store.dispatch('', actions.setShape(kind === 'detail' ? 'round' : 'rect'));
      expect(selection.get()).toEqual({ kind });
    }
    selection.clear();
    expect(selection.get().kind).toBe('none');
  });

  it('suit la table unique quand elle devient un assemblage, et l’inverse', () => {
    const { store, selection } = createApp();
    store.replace('', exampleState());
    const table = (id: string) => ({ kind: 'table', id }) as const;
    selection.select(table('t1'));
    expect(selection.get().kind).toBe('none');
    selection.select(table(AUTO_TABLE));
    store.dispatch('', actions.setShape('round'));
    expect(selection.get()).toEqual(table(AUTO_TABLE));
    store.dispatch('', actions.addTable('rect'));
    expect(selection.get()).toEqual(table('t1'));
    selection.select(table(AUTO_TABLE));
    expect(selection.get().kind).toBe('none');
    selection.select(table('t1'));
    store.dispatch('', actions.singleTable());
    expect(selection.get()).toEqual(table(AUTO_TABLE));
    store.undo();
    expect(selection.get()).toEqual(table('t1'));
    selection.select(table('t2'));
    store.dispatch('', actions.singleTable());
    expect(selection.get().kind).toBe('none');
  });

  it('aucune table d’un assemblage ne s’appelle « auto »', () => {
    const s = parseState(fixture('v1-plusieurs-tables'));
    const file = JSON.parse(fixture('v1-plusieurs-tables').replaceAll('"t2"', '"auto"').replaceAll('"t2:', '"auto:'));
    const { state, repairs } = parseDinner(JSON.stringify(file));
    expect(repairs).toHaveLength(1);
    // Places retirées, réservations et invités suivent la table renommée.
    expect(state).toEqual(s);
    const renamed = actions.raw((x) => ({ ...x, layout: { ...x.layout!, tables: x.layout!.tables.map((t, i) => (i ? t : { ...t, id: AUTO_TABLE })) } }));
    expect(renamed(s)).toMatchObject({ state: s, refused: expect.any(String) });
  });

  it('un message n’en efface pas un autre, et « Annuler » vise la bonne étape', () => {
    const app = createApp();
    app.store.replace('', exampleState());
    app.store.dispatch('Retirer', actions.removeGuest('g8'));
    app.offerUndo('Yanis retiré.');
    app.notices.notify('Pas de meilleur plan.');
    app.store.setSeed(5);
    expect(app.notices.get().map((n) => n.text)).toEqual(['Yanis retiré.', 'Pas de meilleur plan.']);
    app.notices.get()[0]!.action!.run();
    expect(app.store.get().guests).toHaveLength(8);
    expect(app.notices.get()).toHaveLength(1);
    app.offerUndo('Autre.');
    app.store.dispatch('', actions.removeGuest('g1'));
    vi.advanceTimersByTime(6000);
    expect(app.notices.get()).toEqual([]);
  });
});

it('garde les relations en mémoire quand on renomme', () => {
  const s = exampleState();
  const before = pairEntries(s);
  expect(pairEntries(actions.patchGuest('g1', { name: 'Ana' })(s).state)).toBe(before);
  const step = actions.patchPair({ a: 'g5', b: 'g8' }, { type: 'family', role: 'sibling' })(s);
  expect(newLinks(s, step.state)).toBeGreaterThan(0);
});
