import { kinLabel } from './kin.ts';
import type { Criterion, Guest, Reason, Relation, Settings } from './types.ts';

/** Valeurs de départ, à calibrer à l'usage. */
export const DEFAULT_SETTINGS: Settings = {
  weights: {
    interests: 3, extraversion: 2, age: 2, politics: 2, occupation: 1, socialClass: 0.5, sex: 0.5,
  },
  alternateSex: false,
  needPenalty: 0.5,
  lambda: 1,
  planCount: 3,
  seed: 1,
  exhaustiveUpTo: 10,
  annealing: { restarts: 10, iterations: 100_000, tStart: 2, tEnd: 0.01 },
  feasibilityBudget: 200_000,
};

/** Écart d'âge à partir duquel la compatibilité est minimale. */
const MAX_AGE_GAP = 40;
const SIDES = { left: -1, center: 0, right: 1 } as const;

const clamp = (x: number) => Math.max(-1, Math.min(1, x));
const normalize = (list: string[] | undefined) =>
  new Set((list ?? []).map((s) => s.trim().toLowerCase()).filter(Boolean));

function common(a: string[] | undefined, b: string[] | undefined): { shared: string[]; min: number } {
  const setA = normalize(a);
  const setB = normalize(b);
  return { shared: [...setA].filter((x) => setB.has(x)), min: Math.min(setA.size, setB.size) };
}

interface Term { criterion: Criterion; weight: number; value: number; label: string }

/** Critères renseignés chez les deux personnes, chacun avec une valeur dans [-1, 1]. */
function compatibilityTerms(a: Guest, b: Guest, settings: Settings): Term[] {
  const terms: Term[] = [];
  const add = (criterion: Criterion, value: number, label: string, scale = 1) => {
    const weight = settings.weights[criterion] * scale;
    if (weight > 0) terms.push({ criterion, weight, value, label });
  };

  const interests = common(a.interests, b.interests);
  if (interests.min > 0) {
    add('interests', interests.shared.length / interests.min,
      interests.shared.length > 1 ? 'intérêts communs' : 'intérêt commun');
  }
  if (a.extraversion !== undefined && b.extraversion !== undefined) {
    const x = a.extraversion;
    const y = b.extraversion;
    const value = -1 + 2 * (x + y) - 3 * x * y;
    add('extraversion', value, value < 0 ? 'deux personnes réservées' : 'tempéraments complémentaires');
  }
  if (a.age !== undefined && b.age !== undefined) {
    const value = 1 - 2 * Math.min(Math.abs(a.age - b.age) / MAX_AGE_GAP, 1);
    add('age', value, value < 0 ? "grand écart d'âge" : 'âges proches');
  }
  if (a.politics && b.politics) {
    const value = 1 - Math.abs(SIDES[a.politics.side] - SIDES[b.politics.side]);
    add('politics', value, value < 0 ? 'bords politiques opposés' : 'même bord politique',
      Math.sqrt(a.politics.intensity * b.politics.intensity));
  }
  if (a.occupation?.trim() && b.occupation?.trim()) {
    const same = a.occupation.trim().toLowerCase() === b.occupation.trim().toLowerCase();
    add('occupation', same ? 1 : 0, 'même domaine professionnel');
  }
  if (a.socialClass !== undefined && b.socialClass !== undefined) {
    const value = 1 - Math.abs(a.socialClass - b.socialClass) / 2;
    add('socialClass', value, value < 0 ? 'milieux sociaux éloignés' : 'milieux sociaux proches');
  }
  if (settings.alternateSex && a.sex && b.sex) {
    const differ = a.sex !== b.sex;
    add('sex', differ ? 1 : -1, differ ? 'alternance respectée' : 'alternance non respectée');
  }
  return terms;
}

/**
 * Version de la règle ci-dessous, à augmenter quand elle change : un plan enregistré
 * avec une autre version est recalculé.
 */
export const FORMULA = 2;

function relationLabel(relation: Relation, x: Guest, y: Guest, quality: number): string {
  // La relation peut avoir été saisie dans l'autre sens que la paire évaluée.
  const [a, b] = relation.a === x.id ? [x, y] : [y, x];
  const kind = (relation.role && kinLabel(relation.role, a, b)) || relation.link?.trim() || {
    family: 'famille', friend: 'amis', romantic: 'couple', colleague: 'collègues', other: 'se connaissent',
  }[relation.type ?? 'other'];
  return quality < 0 ? `${kind}, relation difficile` : kind;
}

/** Affinité A_ij dans [-1, 1], avec les raisons triées par importance. */
export function pairAffinity(
  a: Guest, b: Guest, relation: Relation | undefined, settings: Settings,
): { value: number; reasons: Reason[] } {
  const closeness = relation?.closeness ?? 0;
  const quality = relation?.quality ?? 0;
  const reasons: Reason[] = [];

  const languages = common(a.languages, b.languages);
  if (languages.min > 0 && languages.shared.length === 0) {
    reasons.push({ criterion: 'languages', impact: -(1 - closeness), label: 'aucune langue commune' });
  } else {
    const terms = compatibilityTerms(a, b, settings);
    const total = terms.reduce((sum, t) => sum + t.weight, 0);
    const compatibility = terms.reduce((sum, t) => sum + (t.weight * t.value) / total, 0);
    // Une bonne entente s'ajoute aux points communs : être proches ne doit pas faire baisser la note.
    // Sinon, l'entente les remplace à mesure que les personnes sont proches.
    const share = quality > 0 && compatibility > 0 ? 1 - closeness * quality : 1 - closeness;
    for (const { criterion, weight, value, label } of terms) {
      reasons.push({ criterion, impact: (share * weight * value) / total, label });
    }
  }
  if (relation) {
    const { conflict = 0, bringTogether = 0 } = relation;
    reasons.push({ criterion: 'relation', impact: closeness * quality, label: relationLabel(relation, a, b, quality) });
    // Hors moyenne, sinon une faible proximité effacerait le conflit.
    reasons.push({ criterion: 'conflict', impact: -conflict, label: 'conflit' });
    reasons.push({ criterion: 'bringTogether', impact: bringTogether, label: 'à rapprocher' });
  }
  return {
    value: clamp(reasons.reduce((sum, r) => sum + r.impact, 0)),
    reasons: reasons
      .filter((r) => Math.abs(r.impact) > 1e-9)
      .sort((x, y) => Math.abs(y.impact) - Math.abs(x.impact)),
  };
}
