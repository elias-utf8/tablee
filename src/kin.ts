import { ofName } from './text.ts';
import type { Guest, KinRole, Relation } from './types.ts';

/** Rôle de la seconde personne quand on connaît celui de la première. */
const INVERSE: Record<KinRole, KinRole> = {
  spouse: 'spouse', partner: 'partner',
  parent: 'child', child: 'parent',
  grandparent: 'grandchild', grandchild: 'grandparent',
  uncle: 'nephew', nephew: 'uncle',
  greatGrandparent: 'greatGrandchild', greatGrandchild: 'greatGrandparent',
  greatUncle: 'greatNephew', greatNephew: 'greatUncle',
  parentInLaw: 'childInLaw', childInLaw: 'parentInLaw',
  parentPartner: 'partnerChild', partnerChild: 'parentPartner',
  sibling: 'sibling', cousin: 'cousin', siblingInLaw: 'siblingInLaw', coparent: 'coparent',
};
export const inverseRole = (role: KinRole): KinRole => INVERSE[role];

/** Au masculin, au féminin, et si le sexe n'est pas renseigné. */
const LABELS: Record<KinRole, readonly [string, string, string]> = {
  spouse: ['mari', 'femme', 'mari ou femme'],
  partner: ['en couple', 'en couple', 'en couple'],
  parent: ['père', 'mère', 'père ou mère'],
  child: ['fils', 'fille', 'fils ou fille'],
  sibling: ['frère', 'sœur', 'frère ou sœur'],
  grandparent: ['grand-père', 'grand-mère', 'grand-père ou grand-mère'],
  grandchild: ['petit-fils', 'petite-fille', 'petit-fils ou petite-fille'],
  uncle: ['oncle', 'tante', 'oncle ou tante'],
  nephew: ['neveu', 'nièce', 'neveu ou nièce'],
  cousin: ['cousin', 'cousine', 'cousin ou cousine'],
  greatGrandparent: ['arrière-grand-père', 'arrière-grand-mère', 'arrière-grand-père ou arrière-grand-mère'],
  greatGrandchild: ['arrière-petit-fils', 'arrière-petite-fille', 'arrière-petit-fils ou arrière-petite-fille'],
  greatUncle: ['grand-oncle', 'grand-tante', 'grand-oncle ou grand-tante'],
  greatNephew: ['petit-neveu', 'petite-nièce', 'petit-neveu ou petite-nièce'],
  parentInLaw: ['beau-père', 'belle-mère', 'beau-père ou belle-mère'],
  childInLaw: ['gendre', 'belle-fille', 'gendre ou belle-fille'],
  siblingInLaw: ['beau-frère', 'belle-sœur', 'beau-frère ou belle-sœur'],
  parentPartner: ["conjoint du parent", "conjointe du parent", "conjoint ou conjointe du parent"],
  partnerChild: ['fils du conjoint', 'fille du conjoint', 'enfant du conjoint'],
  coparent: ["parent d'un même enfant", "parent d'un même enfant", "parent d'un même enfant"],
};
/** Rôles proposés à la saisie, du plus courant au plus rare. */
export const KIN_ROLES = Object.keys(LABELS).filter((r) => r !== 'coparent') as KinRole[];

/** Rôles qui décrivent un couple. */
export const COUPLE_ROLES: readonly KinRole[] = ['spouse', 'partner'];

const nameOf = (g: Guest) => g.name.trim() || 'Sans nom';

/** Par exemple « père d'Émile ». */
export function roleLabel(role: KinRole, who: Guest, of: Guest): string {
  const link = role === 'coparent' || role === 'partner' ? `avec ${nameOf(of)}` : ofName(nameOf(of));
  return `${LABELS[role][who.sex === 'H' ? 0 : who.sex === 'F' ? 1 : 2]} ${link}`;
}

/** Lien complet, lisible quel que soit l'ordre des deux personnes. */
export function kinLabel(role: KinRole, a: Guest, b: Guest): string {
  const both = (men: string, women: string, mixed: string, unknown: string) => {
    const sexes = [a.sex, b.sex].sort().join('');
    return sexes === 'HH' ? men : sexes === 'FF' ? women : sexes === 'FH' ? mixed : unknown;
  };
  switch (role) {
    case 'spouse': return both('mariés', 'mariées', 'mariés', 'mariés');
    case 'partner': return 'en couple';
    case 'sibling': return both('frères', 'sœurs', 'frère et sœur', 'frères ou sœurs');
    case 'cousin': return both('cousins', 'cousines', 'cousins', 'cousins');
    case 'siblingInLaw': return both('beaux-frères', 'belles-sœurs', 'beau-frère et belle-sœur', 'beaux-frères ou belles-sœurs');
    case 'coparent': return "parents d'un même enfant";
    default: return `${nameOf(a)} est ${roleLabel(role, a, b)}`;
  }
}

export interface DerivedLink { a: string; b: string; /** Ce que `a` est pour `b`. */ role: KinRole }

/** Proximité et entente supposées pour un lien déduit, tant qu'il n'est pas précisé. */
export function assumedRelation(role: KinRole): { closeness: number; quality: number } {
  // Deux parents d'un même enfant peuvent être en couple ou séparés : ne rien supposer.
  if (role === 'coparent') return { closeness: 0, quality: 0 };
  const close = role === 'parent' || role === 'child' || role === 'sibling';
  const distant = role.startsWith('great');
  return { closeness: close ? 0.75 : distant ? 0.25 : 0.5, quality: 0.5 };
}

/** Liens dont le sens va de `a` vers `b`, du plus proche au plus lointain. */
const DERIVED = [
  'parent', 'sibling', 'grandparent', 'uncle', 'cousin', 'greatGrandparent', 'greatUncle',
  'parentPartner', 'parentInLaw', 'siblingInLaw', 'coparent',
] as const satisfies readonly KinRole[];

/**
 * Déduit les liens de parenté non saisis à partir des liens saisis. Une paire
 * dont le lien est déjà précis n'est jamais modifiée.
 */
export function deriveKinship(guests: readonly { id: string }[], relations: Relation[]): DerivedLink[] {
  const n = guests.length;
  const indexOf = new Map(guests.map((g, i) => [g.id, i]));
  const sets = () => Array.from({ length: n }, () => new Set<number>());
  const partners = sets();
  const parents = sets();
  const group = guests.map((_, i) => i);
  /** Paires décrites autrement que par un lien familial à préciser. */
  const closed = new Uint8Array(n * n);
  const stated: [a: number, role: KinRole, b: number][] = [];

  for (const { a: idA, b: idB, type, role } of relations) {
    const [a, b] = [indexOf.get(idA), indexOf.get(idB)];
    if (a === undefined || b === undefined) continue;
    if (role || (type && type !== 'family')) closed[a * n + b] = closed[b * n + a] = 1;
    if (type === 'romantic' || (role && COUPLE_ROLES.includes(role))) {
      partners[a]!.add(b);
      partners[b]!.add(a);
    }
    if (!role) continue;
    stated.push([a, role, b], [b, INVERSE[role], a]);
    if (role === 'parent') parents[b]!.add(a);
    if (role === 'child') parents[a]!.add(b);
    if (role === 'sibling') {
      const [from, to] = [group[a]!, group[b]!];
      group.forEach((g, i) => { if (g === from) group[i] = to; });
    }
  }

  const groups = new Map<number, number[]>();
  group.forEach((g, i) => groups.set(g, [...(groups.get(g) ?? []), i]));
  // Une fratrie a les mêmes parents, sauf si cela en donnerait plus de deux
  // (demi-frères et demi-sœurs) : dans ce cas on ne suppose rien.
  for (const members of groups.values()) {
    const all = new Set(members.flatMap((i) => [...parents[i]!]));
    if (members.length > 1 && all.size <= 2) for (const i of members) parents[i] = new Set(all);
  }

  const children = sets();
  parents.forEach((set, child) => set.forEach((p) => children[p]!.add(child)));
  const siblings = parents.map((set, i) => {
    const all = new Set([...groups.get(group[i]!)!, ...[...set].flatMap((p) => [...children[p]!])]);
    all.delete(i);
    return all;
  });
  /** Frère ou sœur déclaré, ou deux parents communs : une demi-sœur a d'autres oncles. */
  const isFullSibling = (a: number, b: number) => group[a] === group[b]
    || [...parents[a]!].filter((p) => parents[b]!.has(p)).length >= 2;

  /** `found[a * n + b]` : un bit par lien de `DERIVED` que `a` a envers `b`. */
  const found = new Uint16Array(n * n);
  const mark = (role: typeof DERIVED[number], a: number, b: number) => { found[a * n + b]! |= 1 << DERIVED.indexOf(role); };
  const grandparents = sets();
  const uncles = sets();

  for (const [a, role, s] of stated) {
    if (role !== 'grandparent' && role !== 'uncle' && role !== 'cousin' && role !== 'greatGrandparent' && role !== 'greatUncle') continue;
    // Valable aussi pour les frères et sœurs de `s`.
    for (const b of [s, ...[...siblings[s]!].filter((x) => isFullSibling(s, x))]) {
      if (a === b) continue;
      mark(role, a, b);
      if (role === 'cousin') mark(role, b, a);
      if (role === 'grandparent') grandparents[b]!.add(a);
      if (role === 'uncle') uncles[b]!.add(a);
    }
  }
  for (let b = 0; b < n; b++) {
    for (const p of parents[b]!) {
      mark('parent', p, b);
      for (const a of parents[p]!) { mark('grandparent', a, b); grandparents[b]!.add(a); }
      for (const a of siblings[p]!) {
        for (const x of [a, ...partners[a]!]) { mark('uncle', x, b); uncles[b]!.add(x); }
        for (const x of children[a]!) mark('cousin', x, b);
      }
      for (const a of partners[p]!) mark('parentPartner', a, b);
      for (const a of parents[b]!) mark('coparent', a, p);
    }
    for (const a of siblings[b]!) mark('sibling', a, b);
    for (const p of partners[b]!) {
      for (const a of parents[p]!) mark('parentInLaw', a, b);
      for (const a of siblings[p]!) { mark('siblingInLaw', a, b); mark('siblingInLaw', b, a); }
    }
  }
  for (let b = 0; b < n; b++) {
    for (const p of parents[b]!) {
      for (const a of grandparents[p]!) mark('greatGrandparent', a, b);
      for (const a of uncles[p]!) mark('greatUncle', a, b);
    }
    for (const g of grandparents[b]!) {
      for (const a of parents[g]!) mark('greatGrandparent', a, b);
      for (const s of siblings[g]!) for (const a of [s, ...partners[s]!]) mark('greatUncle', a, b);
    }
  }

  const links: DerivedLink[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const both = found[i * n + j]! | found[j * n + i]!;
      if (both === 0 || closed[i * n + j]) continue;
      // Bit le plus bas : le lien le plus proche.
      const bit = both & -both;
      const [a, b] = found[i * n + j]! & bit ? [i, j] : [j, i];
      links.push({ a: guests[a]!.id, b: guests[b]!.id, role: DERIVED[31 - Math.clz32(bit)]! });
    }
  }
  return links;
}
