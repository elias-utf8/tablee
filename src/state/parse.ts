import { DEFAULT_SETTINGS } from '../affinity.ts';
import { KIN_ROLES } from '../kin.ts';
import { overlaps, snapTable } from '../layout.ts';
import { InputError, type Criterion, type LayoutTable, type Need } from '../types.ts';
import { AUTO_TABLE, emptyState, LIMITS, pairKey, seatIds, type AppState, type GuestEntry, type Pair } from './model.ts';

const NEEDS: Need[] = ['tableEnd', 'mobility', 'hearing', 'leftHanded', 'kitchen'];
type Json = Record<string, unknown>;

/**
 * Passage d'une version à la suivante : `MIGRATIONS[1]` transformera un fichier de
 * version 1 en version 2. Ne jamais modifier une migration publiée, et ajouter un
 * fichier figé dans `tests/fixtures`.
 */
const MIGRATIONS: Record<number, (file: Json) => Json> = {};
const VERSION = 1;

function fail(what: string): never {
  throw new InputError(`Fichier illisible : ${what}.`);
}
const isObject = (x: unknown): x is Json => typeof x === 'object' && x !== null && !Array.isArray(x);
const isText = (x: unknown): x is string => typeof x === 'string';
const isBoolean = (x: unknown): x is boolean => typeof x === 'boolean';
const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const between = (min: number, max: number) => (x: unknown): x is number => isNumber(x) && x >= min && x <= max;
const oneOf = <T>(values: readonly T[]) => (x: unknown): x is T => values.includes(x as T);
/** Retire les champs absents. */
const compact = <T extends object>(x: T): T =>
  Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined)) as T;

/** Lit des champs en notant dans `repairs` ce qui a dû être ignoré. */
function reader(repairs: string[], owner: string) {
  const field = <T>(x: unknown, what: string, valid: (x: unknown) => x is T): T | undefined => {
    if (x === undefined || x === null) return undefined;
    if (valid(x)) return x;
    repairs.push(`${owner} : ${what} ignoré, valeur impossible.`);
    return undefined;
  };
  const texts = (x: unknown, what: string): string[] | undefined => {
    const all = field(x, what, Array.isArray) as unknown[] | undefined;
    const kept = all?.filter(isText);
    if (kept && kept.length < all!.length) repairs.push(`${owner} : ${what} en partie ignoré.`);
    return kept;
  };
  return { field, texts };
}

/** Lit une fiche. Les valeurs impossibles sont ignorées et notées dans `repairs`. */
export function readGuest(g: Json, id: string, repairs: string[]): GuestEntry {
  const name = isText(g.name) ? g.name : '';
  if (!isText(g.name)) repairs.push(`Invité ${id} : nom absent.`);
  const { field, texts } = reader(repairs, name.trim() || 'Sans nom');
  const politics = field(g.politics, 'bord politique', (x): x is NonNullable<GuestEntry['politics']> =>
    isObject(x) && oneOf(['left', 'center', 'right'])(x.side) && between(0, 1)(x.intensity));
  const needs = texts(g.needs, 'besoins');
  const known = needs?.filter(oneOf(NEEDS));
  if (known && known.length < needs!.length) repairs.push(`${name} : besoin inconnu ignoré.`);
  return compact<GuestEntry>({
    id, name,
    age: field(g.age, 'âge', between(0, 150)),
    interests: texts(g.interests, "centres d'intérêt"),
    extraversion: field(g.extraversion, 'tempérament', between(0, 1)),
    sex: field(g.sex, 'sexe', isText),
    politics: politics && { side: politics.side, intensity: politics.intensity },
    socialClass: field(g.socialClass, 'milieu social', between(1, 5)),
    occupation: field(g.occupation, 'métier', isText),
    languages: texts(g.languages, 'langues'),
    notAtEnd: field(g.notAtEnd, 'bout de table', isBoolean),
    table: field(g.table, 'table', isText),
    needs: known,
  });
}

/** Lit les valeurs d'une relation, entre deux personnes déjà vérifiées. */
export function readPair(p: Json, a: string, b: string, owner: string, repairs: string[]): Pair {
  const { field } = reader(repairs, owner);
  return compact<Pair>({
    a, b,
    type: field(p.type, 'type de relation', oneOf(['family', 'friend', 'romantic', 'colleague', 'other'] as const)),
    role: field(p.role, 'lien de parenté', oneOf([...KIN_ROLES, 'coparent'] as const)),
    link: field(p.link, 'précision', isText),
    closeness: field(p.closeness, 'proximité', between(0, 1)),
    quality: field(p.quality, 'entente', between(-1, 1)),
    conflict: field(p.conflict, 'conflit', between(0, 1)),
    bringTogether: field(p.bringTogether, 'rapprochement', between(0, 1)),
    rule: field(p.rule, 'placement', oneOf(['together', 'apart'] as const)),
  });
}

function readTables(list: unknown[], repairs: string[]): LayoutTable[] {
  const tables: LayoutTable[] = [];
  for (const t of list) {
    if (!isObject(t) || !(t.shape === 'rect' || t.shape === 'round')) {
      repairs.push('Une table illisible a été retirée.');
      continue;
    }
    const taken = (id: unknown) => !isText(id) || id === AUTO_TABLE || tables.some((x) => x.id === id);
    let id = t.id;
    // Ne pas prendre l'identifiant d'une table lue plus loin.
    const later = (x: unknown) => list.some((other) => isObject(other) && other.id === x);
    if (taken(id)) for (let k = 1; taken(id) || later(id); k++) id = `t${k}`;
    const name = isText(t.name) ? t.name : 'Table';
    const problems = repairs.length;
    const size = (x: unknown, min: number, max: number, usual: number) => {
      const value = isNumber(x) ? Math.max(min, Math.min(max, Math.round(x))) : usual;
      if (value !== x) repairs.push(`${name} : nombre de places corrigé.`);
      return value;
    };
    const placed = isNumber(t.x) && isNumber(t.y);
    if (id !== t.id || name !== t.name || !placed) repairs.push(`${name} : identifiant, nom ou position corrigé.`);
    const base = { id: id as string, name, x: placed ? t.x as number : 0, y: placed ? t.y as number : 0 };
    let table: LayoutTable;
    if (t.shape === 'round') {
      const turned = reader(repairs, name).field(t.turned, 'sens', isBoolean);
      table = compact<LayoutTable>({ ...base, shape: 'round', seats: size(t.seats, 1, LIMITS.round, 5), turned });
    } else {
      table = { ...base, shape: 'rect', across: size(t.across, 0, LIMITS.side, 2), down: size(t.down, 0, LIMITS.side, 1) };
      if (table.across + table.down === 0) {
        table.across = 1;
        repairs.push(`${name} n'avait aucune place : deux lui ont été rendues.`);
      }
    }
    if (repairs.length > problems && tables.some((o) => overlaps(table, o))) {
      table = { ...table, ...snapTable([...tables, table], table.id, table) };
    }
    tables.push(table);
  }
  return tables;
}

/**
 * Lit un repas exporté ou enregistré. Ne retire que les morceaux invalides, et les
 * décrit dans `repairs`. Lève `InputError` si rien n'est exploitable.
 */
export function parseDinner(json: string): { state: AppState; repairs: string[] } {
  let s: unknown;
  try {
    s = JSON.parse(json);
  } catch {
    fail("ce n'est pas du JSON");
  }
  if (!isObject(s) || !Array.isArray(s.guests)) fail("ce n'est pas un plan de table");
  const repairs: string[] = [];
  let version = s.version;
  if (version === undefined) { version = 1; repairs.push('Numéro de version absent.'); }
  if (!Number.isInteger(version) || (version as number) < 1) fail('version inconnue');
  if ((version as number) > VERSION) fail('il vient d\'une version plus récente du site');
  let file: Json = s;
  for (let v = version as number; v < VERSION; v++) file = MIGRATIONS[v]!(file);
  return { state: readDinner(file, repairs), repairs };
}

function readDinner(s: Json, repairs: string[]): AppState {
  const usual = emptyState();
  const { field } = reader(repairs, 'Réglages');
  const items = (x: unknown, what: string): unknown[] => {
    if (!Array.isArray(x)) repairs.push(`${what} : liste absente.`);
    return Array.isArray(x) ? x : [];
  };
  /** Valeur obligatoire, remplacée par celle de départ si elle manque. */
  const required = <T>(x: unknown, what: string, valid: (x: unknown) => x is T, fallback: T): T => {
    const value = field(x, what, valid);
    if (x === undefined || x === null) repairs.push(`Réglages : ${what} absent.`);
    return value ?? fallback;
  };

  let layout: AppState['layout'];
  let renamed: string | undefined;
  if (isObject(s.layout)) {
    const list = items(s.layout.tables, 'Tables');
    const tables = readTables(list, repairs);
    // Une table au nom réservé change d'identifiant : ses places retirées et ses invités la suivent.
    if (list.some((t) => isObject(t) && t.id === AUTO_TABLE)) {
      renamed = tables.find((t) => !list.some((x) => isObject(x) && x.id === t.id))?.id;
    }
    const closed = items(s.layout.closed, 'Places retirées').filter(isText)
      .map((slot) => (renamed && slot.startsWith(`${AUTO_TABLE}:`) ? renamed + slot.slice(AUTO_TABLE.length) : slot));
    if (tables.length > 0) layout = { tables, closed };
    else repairs.push('Aucune table lisible : retour à une seule table.');
  } else field(s.layout, 'tables', isObject);

  const ids = new Set<string>();
  const rawGuests = s.guests as unknown[];
  let next = Math.max(0, ...rawGuests.map((g) => (isObject(g) && isText(g.id) && /^g\d{1,9}$/.test(g.id) ? Number(g.id.slice(1)) : 0)));
  const guests = rawGuests.flatMap((g): GuestEntry[] => {
    if (!isObject(g)) { repairs.push('Un invité illisible a été retiré.'); return []; }
    let id = g.id;
    if (!isText(id) || ids.has(id)) {
      // Garder la personne, sous un autre identifiant.
      id = `g${++next}`;
      repairs.push(`${isText(g.name) ? g.name : 'Un invité'} : identifiant absent ou en double, remplacé.`);
    }
    ids.add(id as string);
    const guest = readGuest(g, id as string, repairs);
    if (renamed && guest.table === AUTO_TABLE) guest.table = renamed;
    if (guest.table !== undefined && !layout?.tables.some((t) => t.id === guest.table)) {
      if (layout || s.layout) repairs.push(`${guest.name} : table inconnue ignorée.`);
      delete guest.table;
    }
    return [guest];
  });

  const nameOf = new Map(guests.map((g) => [g.id, g.name.trim() || 'Sans nom']));
  const seen = new Set<string>();
  const pairs = items(s.pairs, 'Relations').flatMap((p): Pair[] => {
    if (!isObject(p) || !isText(p.a) || !isText(p.b) || p.a === p.b || !nameOf.has(p.a) || !nameOf.has(p.b)) {
      repairs.push('Une relation avec une personne absente a été retirée.');
      return [];
    }
    const { a, b } = p;
    const owner = `${nameOf.get(a)} et ${nameOf.get(b)}`;
    if (seen.has(pairKey({ a, b }))) { repairs.push(`${owner} : relation en double retirée.`); return []; }
    seen.add(pairKey({ a, b }));
    return [readPair(p, a, b, owner, repairs)];
  });

  const weights = field(s.weights, 'poids', isObject) ?? {};
  const last = field(s.last, 'numérotation', (x): x is NonNullable<AppState['last']> =>
    isObject(x) && between(0, 1e9)(x.guest) && between(0, 1e9)(x.table));
  const state = compact<AppState>({
    version: 1, layout, guests, pairs, locks: [],
    shape: required(s.shape, 'forme de la table', oneOf(['round', 'rect'] as const), usual.shape),
    ends: required(s.ends, 'bouts de table', oneOf([0, 1, 2] as const), usual.ends),
    accessibleSeats: [], kitchenSeats: [],
    // Absent des fichiers exportés avant l'ajout des liens de parenté.
    useDerived: field(s.useDerived, 'liens déduits', isBoolean) ?? true,
    alternateSex: required(s.alternateSex, 'alternance', isBoolean, usual.alternateSex),
    weights: Object.fromEntries((Object.keys(DEFAULT_SETTINGS.weights) as Criterion[]).map((k) =>
      [k, Math.max(0, required(weights[k], `poids « ${k} »`, isNumber, usual.weights[k]))])) as AppState['weights'],
    lambda: Math.max(0, required(s.lambda, 'équité', isNumber, usual.lambda)),
    seed: required(s.seed, 'graine', isNumber, usual.seed),
    last: last && { guest: Math.floor(last.guest), table: Math.floor(last.table) },
  });

  const seatCount = seatIds(state).length;
  const isSeat = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) < seatCount;
  const marks = (x: unknown, what: string) => {
    const list = items(x, what);
    const kept = [...new Set(list.filter(isSeat))];
    if (kept.length < list.length) repairs.push(`${what} : places inconnues ignorées.`);
    return kept;
  };
  state.accessibleSeats = marks(s.accessibleSeats, "Places faciles d'accès");
  state.kitchenSeats = marks(s.kitchenSeats, 'Places près de la cuisine');
  for (const l of items(s.locks, 'Places verrouillées')) {
    if (isObject(l) && isText(l.guest) && nameOf.has(l.guest) && isSeat(l.seat)
      && !state.locks.some((x) => x.guest === l.guest || x.seat === l.seat)) state.locks.push({ guest: l.guest, seat: l.seat });
    else repairs.push('Un verrou invalide a été retiré.');
  }
  return state;
}

/** Lecture stricte : lève `InputError` dès qu'une réparation serait nécessaire. */
export function parseState(json: string): AppState {
  const { state, repairs } = parseDinner(json);
  if (repairs.length > 0) fail(repairs[0]!.replace(/\.$/, ''));
  return state;
}
