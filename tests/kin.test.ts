import { describe, expect, it } from 'vitest';
import { deriveKinship, inverseRole, kinLabel, roleLabel } from '../src/kin.ts';
import type { Guest, KinRole, Relation } from '../src/types.ts';

const guest = (id: string, sex?: string): Guest => ({ id, name: id, ...(sex && { sex }) });
const is = (a: string, role: KinRole, b: string): Relation => ({ a, b, type: 'family', role });
const couple = (a: string, b: string): Relation => ({ a, b, type: 'romantic' });

/** Ce que `a` est pour `b` d'après la déduction. */
function derived(relations: Relation[], a: string, b: string): KinRole | undefined {
  const ids = [...new Set([...relations.flatMap((r) => [r.a, r.b]), a, b])];
  const link = deriveKinship(ids.map((id) => guest(id)), relations)
    .find((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));
  return link && (link.a === a ? link.role : inverseRole(link.role));
}

describe('déduction', () => {
  const family = [
    is('Papi', 'parent', 'Papa'), is('Tata', 'child', 'Papi'),
    is('Papa', 'parent', 'Léo'), is('Zoé', 'child', 'Papa'),
    is('Tata', 'parent', 'Max'), couple('Tata', 'Tonton'), couple('Léo', 'Ana'),
  ];
  it.each<[string, KinRole, string]>([
    ['Papa', 'sibling', 'Tata'],
    ['Léo', 'sibling', 'Zoé'],
    ['Papi', 'grandparent', 'Léo'],
    ['Max', 'grandchild', 'Papi'],
    ['Tata', 'uncle', 'Zoé'],
    ['Léo', 'nephew', 'Tata'],
    ['Tonton', 'uncle', 'Léo'],
    ['Max', 'cousin', 'Zoé'],
    ['Papa', 'parentInLaw', 'Ana'],
    ['Ana', 'siblingInLaw', 'Zoé'],
    ['Tonton', 'childInLaw', 'Papi'],
    ['Tonton', 'siblingInLaw', 'Papa'],
    ['Tonton', 'parentPartner', 'Max'],
  ])('%s est %s de %s', (a, role, b) => {
    expect(derived(family, a, b)).toBe(role);
    expect(derived(family, b, a)).toBe(inverseRole(role));
  });

  it('ne déduit rien sans rapport, ni sur une paire déjà précisée', () => {
    expect(derived(family, 'Ana', 'Max')).toBeUndefined();
    expect(derived(family, 'Papi', 'Papa')).toBeUndefined();
    expect(derived([...family, { a: 'Léo', b: 'Zoé', type: 'friend' }], 'Léo', 'Zoé')).toBeUndefined();
  });

  it('étend un lien saisi à la fratrie', () => {
    const links = [is('Léo', 'sibling', 'Zoé'), is('Papa', 'parent', 'Léo'), is('Jo', 'uncle', 'Léo'), is('Sam', 'cousin', 'Zoé')];
    expect(derived(links, 'Papa', 'Zoé')).toBe('parent');
    expect(derived(links, 'Jo', 'Zoé')).toBe('uncle');
    expect(derived(links, 'Sam', 'Léo')).toBe('cousin');
  });

  it('ne donne pas plus de deux parents à une fratrie recomposée', () => {
    const links = [
      is('Léo', 'sibling', 'Zoé'), is('Papa', 'parent', 'Léo'), is('Papa', 'parent', 'Zoé'),
      is('Mia', 'parent', 'Léo'), is('Eve', 'parent', 'Zoé'),
    ];
    expect(derived(links, 'Eve', 'Léo')).toBeUndefined();
  });

  const half = [is('Papa', 'parent', 'Léo'), is('Mia', 'parent', 'Léo'), is('Papa', 'parent', 'Zoé'), is('Eve', 'parent', 'Zoé')];
  it.each(['uncle', 'grandparent', 'cousin'] as const)('ne prête pas à une demi-sœur le lien « %s » saisi', (role) => {
    expect(derived([...half, is('Jo', role, 'Léo')], 'Léo', 'Zoé')).toBe('sibling');
    expect(derived([...half, is('Jo', role, 'Léo')], 'Jo', 'Zoé')).toBeUndefined();
    const full = [...half.slice(0, 3), is('Mia', 'parent', 'Zoé')];
    expect(derived([...full, is('Jo', role, 'Léo')], 'Jo', 'Zoé')).toBe(role);
  });

  it.each<[string, KinRole, string]>([
    ['Aïeul', 'greatGrandparent', 'Bébé'], ['Bébé', 'greatGrandchild', 'Aïeul'], ['Tata', 'greatUncle', 'Bébé'],
    ['Tonton', 'greatUncle', 'Bébé'], ['Oncle Jo', 'greatUncle', 'Bébé'], ['Mamie', 'greatGrandparent', 'Bébé'],
  ])('sur trois générations, %s est %s de %s', (a, role, b) => {
    // Tata et Papi sont frère et sœur. Oncle Jo et Mamie ne sont saisis qu'envers Papa.
    const links = [
      is('Aïeul', 'parent', 'Papi'), is('Tata', 'sibling', 'Papi'), couple('Tata', 'Tonton'), is('Papi', 'parent', 'Papa'),
      is('Papa', 'parent', 'Bébé'), is('Oncle Jo', 'uncle', 'Papa'), is('Mamie', 'grandparent', 'Papa'),
    ];
    expect(derived(links, a, b)).toBe(role);
  });

  it.each(['spouse', 'partner'] as const)('traite « %s » comme un couple', (role) => {
    expect(derived([is('Papa', 'parent', 'Léo'), is('Ana', role, 'Léo')], 'Papa', 'Ana')).toBe('parentInLaw');
  });

  it('ne suppose pas que deux parents sont en couple', () => {
    expect(derived([is('Papa', 'parent', 'Léo'), is('Mia', 'parent', 'Léo')], 'Papa', 'Mia')).toBe('coparent');
  });
});

it('écrit les liens en français', () => {
  const [victor, emile, alma] = [guest('Victor', 'H'), guest('Émile', 'H'), guest('Alma', 'F')] as const;
  expect(roleLabel('parent', victor, emile)).toBe("père d'Émile");
  expect(roleLabel('child', alma, victor)).toBe('fille de Victor');
  expect(roleLabel('parent', guest('Sam'), emile)).toBe("père ou mère d'Émile");
  expect(roleLabel('spouse', victor, alma)).toBe("mari d'Alma");
  expect(roleLabel('partner', victor, alma)).toBe('en couple avec Alma');
  expect(kinLabel('sibling', emile, alma)).toBe('frère et sœur');
  expect(kinLabel('parent', victor, emile)).toBe("Victor est père d'Émile");
  expect(kinLabel('spouse', alma, guest('Zoé', 'F'))).toBe('mariées');
  expect(kinLabel('spouse', alma, victor)).toBe('mariés');
  expect(roleLabel('parent', victor, guest('Yves'))).toBe("père d'Yves");
  expect(roleLabel('parent', victor, guest('Yanis'))).toBe('père de Yanis');
  expect(roleLabel('greatUncle', alma, victor)).toBe('grand-tante de Victor');
  expect(roleLabel('greatGrandchild', victor, alma)).toBe("arrière-petit-fils d'Alma");
});
