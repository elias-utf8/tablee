import { inverseRole, kinLabel, roleLabel } from '../../kin.ts';
import type { AppState, GuestEntry, Pair } from '../../state/model.ts';
import { ofName } from '../../text.ts';
import type { Guest, KinRole, NeighborExplanation, Reason, UnmetNeed } from '../../types.ts';

/** Listes de choix et phrases des panneaux. Aucun accès à l'état ni au navigateur. */

export const displayName = (g: Pick<Guest, 'name'> | undefined) => g?.name.trim() || 'Sans nom';
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const labelOf = (options: readonly (readonly [string | number, string])[], value: unknown) => options.find(([v]) => v === value)?.[1];
const list = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(', ');

// -------------------------------------------------------------------- Invités

const TEMPERS = [
  [0, 'Très réservé'], [0.25, 'Plutôt réservé'], [0.5, 'Entre les deux'], [0.75, 'Plutôt extraverti'], [1, 'Très extraverti'],
] as const;
/** Accordés avec la personne : « Plutôt réservée ». */
export const tempers = (sex: string | undefined) =>
  TEMPERS.map(([v, text]) => [v as number, sex === 'F' && v !== 0.5 ? `${text}e` : text] as const);
export const SIDES = [['left', 'Gauche'], ['center', 'Centre'], ['right', 'Droite']] as const;
export const INTENSITIES = [[0, 'Indifférent'], [0.5, 'Modéré'], [1, 'Très engagé']] as const;
export const CLASSES = [
  [1, 'Populaire'], [2, 'Moyenne inférieure'], [3, 'Moyenne'], [4, 'Moyenne supérieure'], [5, 'Aisée'],
] as const;
export const SEXES = [['F', 'Femme'], ['H', 'Homme'], ['X', 'Autre']] as const;
export const TABLE_END = [['prefer', 'De préférence'], ['never', 'Jamais']] as const;
/** Le besoin « bout de table » se règle à part. */
export const NEEDS = [
  ['mobility', "Place facile d'accès"], ['hearing', 'Entend mal, à placer au centre'],
  ['leftHanded', 'Gaucher, côté gauche libre'], ['kitchen', 'Près de la cuisine'],
] as const;
const SHORT_NEEDS: Record<string, string> = {
  mobility: 'accès facile', hearing: 'entend mal', leftHanded: 'gaucher', kitchen: 'près de la cuisine',
};

export const needsSummary = (g: Guest) => (g.needs ?? []).flatMap((n) => SHORT_NEEDS[n] ?? []).join(', ');

export const detailsSummary = (g: Guest) => list(
  labelOf(SEXES, g.sex)?.toLowerCase(), g.occupation?.trim(), g.languages?.join(', '),
  labelOf(SIDES, g.politics?.side)?.toLowerCase(), g.socialClass !== undefined && 'milieu social',
);

export function guestSummary(g: GuestEntry, layout: AppState['layout']): string {
  const table = g.table && layout?.tables.find((t) => t.id === g.table);
  return list(
    g.age !== undefined && `${g.age} ans`,
    table && `à ${table.name.trim() || 'une table choisie'}`,
    g.interests?.join(', '),
    g.extraversion !== 0.5 && labelOf(tempers(g.sex), g.extraversion)?.toLowerCase(),
    g.notAtEnd && 'jamais en bout',
    needsSummary(g),
  );
}

/** Sans accents ni majuscules, pour trouver « Hélène » avec « helene ». */
export const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
/** Chaque mot cherché doit apparaître quelque part. */
export function matches(text: string, search: string): boolean {
  const where = plain(text);
  return plain(search).split(/\s+/).every((w) => where.includes(w));
}

// ------------------------------------------------------------------ Relations

export const CLOSENESS = [
  [0, 'Ne se connaissent pas'], [0.25, 'Se connaissent un peu'], [0.5, 'Assez proches'], [0.75, 'Proches'], [1, 'Très proches'],
] as const;
export const QUALITIES = [[1, 'Excellente'], [0.5, 'Bonne'], [0, 'Neutre'], [-0.5, 'Tendue'], [-1, 'Très mauvaise']] as const;
export const CONFLICTS = [[0.3, 'Léger'], [0.6, 'Sérieux'], [1, 'Grave']] as const;

export type Link = Pick<Pair, 'type' | 'role'>;
const family = (...roles: KinRole[]) => roles.map((role): Link => ({ type: 'family', role }));
/** Un seul choix pour la sorte de relation et le lien précis, le couple en premier. */
const LINK_GROUPS: readonly (readonly [string, readonly Link[]])[] = [
  ['Couple', [{ type: 'romantic', role: 'spouse' }, { type: 'romantic', role: 'partner' }]],
  ['Famille proche', family('parent', 'child', 'sibling', 'grandparent', 'grandchild')],
  ['Belle-famille', family('parentInLaw', 'childInLaw', 'siblingInLaw', 'parentPartner', 'partnerChild')],
  ['Famille élargie', [
    ...family('uncle', 'nephew', 'cousin', 'greatGrandparent', 'greatGrandchild', 'greatUncle', 'greatNephew'), { type: 'family' }]],
  ['Autres liens', [{ type: 'friend' }, { type: 'colleague' }, { type: 'other' }]],
];

/** Un couple sans précision et « en couple » disent la même chose. */
export const linkKey = ({ type, role }: Link): string => role ?? (type === 'romantic' ? 'partner' : type ?? '');

function linkLabel({ type, role }: Link, a: Guest, b: Guest): string {
  if (role) return roleLabel(role, a, b);
  const of = ofName(displayName(b));
  switch (type) {
    case 'family': return `de la famille ${of} (à préciser)`;
    case 'friend': return `${a.sex === 'F' ? 'amie' : 'ami'} ${of}`;
    case 'colleague': return `collègue ${of}`;
    default: return `une connaissance ${of}`;
  }
}

/** Choix de « a est … ». « Parents d'un même enfant » ne se saisit pas : il n'apparaît que s'il a été déduit. */
export function linkOptions(a: Guest, b: Guest, current: Link): { group: string; options: { key: string; label: string; link: Link }[] }[] {
  return LINK_GROUPS.map(([group, links]) => ({
    group,
    options: [...links, ...(group === 'Famille élargie' && current.role === 'coparent' ? family('coparent') : [])]
      .map((link) => ({ key: linkKey(link), label: linkLabel(link, a, b), link })),
  }));
}

/** Proximité et entente de départ quand on choisit un lien, pour qu'il compte dans le placement. */
export function linkDefaults({ type, role }: Link): { closeness: number; quality: number } {
  if (type === 'romantic') return { closeness: 1, quality: 0.5 };
  if (type === 'friend') return { closeness: 0.75, quality: 0.5 };
  if (type === 'family') {
    const close = role === 'parent' || role === 'child' || role === 'sibling';
    return { closeness: close ? 0.75 : role?.startsWith('great') ? 0.25 : 0.5, quality: 0.5 };
  }
  return { closeness: 0.5, quality: type === 'colleague' ? 0 : 0.5 };
}

/** `assumed` : proximité et entente ne sont que supposées, le nouveau lien les remplace. */
export function linkPatch(pair: Pair, link: Link | undefined, assumed: boolean): Partial<Pair> {
  const untouched = assumed || (pair.closeness === undefined && pair.quality === undefined);
  return { type: link?.type, role: link?.role, ...(link && untouched && linkDefaults(link)) };
}
/** Une entente sans proximité ne compte pas : supposer que ces personnes se connaissent. */
export const qualityPatch = (pair: Pair, quality: number, assumed: boolean): Partial<Pair> =>
  ({ quality, ...(quality !== 0 && !pair.closeness && (assumed || pair.closeness === undefined) && { closeness: 0.5 }) });

const OLDER: readonly (KinRole | undefined)[] = ['parent', 'grandparent', 'greatGrandparent'];
const YOUNGER: readonly (KinRole | undefined)[] = ['child', 'grandchild', 'greatGrandchild'];
/** Lien qui contredit les âges, sans doute saisi à l'envers. */
export function reversedBy(pair: Pair, a: Guest, b: Guest): { older: Guest; younger: Guest } | undefined {
  const older = OLDER.includes(pair.role) ? a : YOUNGER.includes(pair.role) ? b : undefined;
  const younger = older === a ? b : a;
  return older?.age !== undefined && younger.age !== undefined && older.age <= younger.age ? { older, younger } : undefined;
}

function linkText(p: Pair, a: Guest, b: Guest): string | undefined {
  // Un lien à double sens se dit pour les deux, les autres pour la première personne : « mère de Sofia ».
  if (p.role) return inverseRole(p.role) === p.role ? kinLabel(p.role, a, b) : roleLabel(p.role, a, b);
  switch (p.type) {
    case 'romantic': return 'en couple';
    case 'family': return p.link?.trim() ? 'famille' : 'famille, lien à préciser';
    case 'friend': return a.sex === 'F' && b.sex === 'F' ? 'amies' : 'amis';
    case 'colleague': return 'collègues';
    case 'other': return p.link?.trim() ? undefined : 'se connaissent';
    default: return undefined;
  }
}

export const conflictSummary = (p: Pair) => list(
  p.conflict ? `conflit ${labelOf(CONFLICTS, p.conflict)?.toLowerCase() ?? ''}`.trim() : undefined,
  p.bringTogether ? 'à rapprocher' : undefined, p.link?.trim(),
);

/** « Mère de Sofia, toujours côte à côte ». `a` est la personne nommée en premier, dans les deux sens de `p`. */
export function pairSummary(pair: Pair, a: Guest, b: Guest): string {
  const p = pair.role && pair.a !== a.id ? { ...pair, role: inverseRole(pair.role) } : pair;
  return capital(list(
    linkText(p, a, b), p.link?.trim(),
    p.rule === 'together' ? 'toujours côte à côte' : p.rule === 'apart' ? 'jamais côte à côte' : undefined,
    p.conflict ? 'conflit' : undefined,
    p.quality !== undefined && p.quality < 0 && `entente ${labelOf(QUALITIES, p.quality)?.toLowerCase() ?? 'difficile'}`,
    p.bringTogether ? 'à rapprocher' : undefined,
  ) || 'lien à préciser');
}

// -------------------------------------------------------------------- Entente

export const affinityWord = (x: number) =>
  (x >= 0.45 ? 'Bonne entente' : x >= 0.05 ? 'Entente correcte' : x > -0.05 ? 'Neutre' : 'Entente difficile');

function shared(a: Guest, b: Guest): string[] {
  const clean = (g: Guest) => new Set((g.interests ?? []).map((x) => x.trim().toLowerCase()).filter(Boolean));
  const other = clean(b);
  return [...clean(a)].filter((x) => other.has(x));
}

/** `after` : forme à employer après « malgré », si elle diffère. */
function reasonText(r: Reason, a: Guest, b: Guest): { text: string; after?: string } {
  const good = r.impact > 0;
  switch (r.criterion) {
    case 'interests': {
      const common = shared(a, b);
      const what = common.length > 0 ? ` (${common.slice(0, 2).join(', ')}${common.length > 2 ? '…' : ''})` : '';
      return { text: `${common.length > 1 ? 'des intérêts communs' : 'un intérêt commun'}${what}` };
    }
    case 'extraversion': return { text: good ? 'des tempéraments complémentaires' : 'deux tempéraments réservés' };
    case 'age': return { text: good ? 'des âges proches' : "un grand écart d'âge" };
    case 'politics': return { text: good ? 'le même bord politique' : 'des opinions politiques opposées' };
    case 'occupation': return { text: 'le même domaine professionnel' };
    case 'socialClass': return { text: good ? 'des milieux sociaux proches' : 'des milieux sociaux éloignés' };
    case 'sex': return { text: good ? "l'alternance des sexes" : "l'alternance des sexes non respectée" };
    case 'languages': return { text: 'aucune langue commune', after: "l'absence de langue commune" };
    case 'conflict': return { text: 'un conflit entre eux', after: 'leur conflit' };
    case 'bringTogether': return { text: 'votre souhait de les rapprocher' };
    case 'relation': return { text: r.label, after: good ? 'leur lien' : 'une relation difficile' };
  }
}

/** Une phrase simple : « Un intérêt commun (jardinage), malgré un grand écart d'âge. » */
export function explain({ affinity, reasons }: Pick<NeighborExplanation, 'affinity' | 'reasons'>, a: Guest, b: Guest): string {
  // Une cause bien plus faible que les autres n'explique rien.
  const strongest = Math.max(0, ...reasons.map((r) => Math.abs(r.impact)));
  const told = reasons.filter((r) => Math.abs(r.impact) >= strongest / 8);
  if (told.length === 0) return "Vos informations ne les rapprochent ni ne les opposent.";
  const good = told.filter((r) => r.impact > 0);
  const bad = told.filter((r) => r.impact < 0);
  const [main, other] = affinity <= -0.05 ? [bad, good] : [good, bad];
  const [lead, against] = main.length > 0 ? [main, other] : [other, main];
  // Le lien ouvre la phrase : « Ada est mère de Bob, avec un intérêt commun. »
  const first = lead.find((r) => r.criterion === 'relation');
  const parts = [...(first ? [first] : []), ...lead.filter((r) => r !== first)].slice(0, 2).map((r) => reasonText(r, a, b).text);
  const text = parts.join(first ? ', avec ' : ' et ');
  const but = against[0] && reasonText(against[0], a, b);
  return `${capital(text)}${but ? `, malgré ${but.after ?? but.text}` : ''}.`;
}

export function unmetText({ need, unavailable }: UnmetNeed, g: Guest): string {
  const name = displayName(g);
  const mark = (what: string, box: string) =>
    `Aucune place n'est indiquée comme ${what}. Choisissez une place sur le plan, puis cochez « ${box} ».`;
  switch (need) {
    case 'tableEnd': return unavailable ? `${name} préfère un bout de table, mais il n'y en a pas.` : `${name} préfère un bout de table et n'en a pas dans ce plan.`;
    case 'mobility': return unavailable ? mark("facile d'accès", "Facile d'accès") : `${name} n'a pas une place facile d'accès dans ce plan.`;
    case 'hearing': return `${name} entend mal et n'est pas au centre des conversations dans ce plan.`;
    case 'leftHanded': return `${name} n'a pas le côté gauche libre dans ce plan.`;
    case 'kitchen': return unavailable ? mark('proche de la cuisine', 'Près de la cuisine') : `${name} n'est pas près de la cuisine dans ce plan.`;
  }
}
