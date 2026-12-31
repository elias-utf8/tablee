export type Need = 'tableEnd' | 'mobility' | 'hearing' | 'leftHanded' | 'kitchen';

/** Tous les critères sont facultatifs : un critère absent est ignoré. */
export interface Guest {
  id: string;
  name: string;
  age?: number;
  interests?: string[];
  /** 0 = très timide, 1 = très extraverti. */
  extraversion?: number;
  sex?: string;
  /** `intensity` de 0 (indifférent) à 1 (très engagé). */
  politics?: { side: 'left' | 'center' | 'right'; intensity: number };
  /** Échelle ordinale de 1 à 5. */
  socialClass?: number;
  /** Domaine du métier ou des études. */
  occupation?: string;
  languages?: string[];
  needs?: Need[];
}

/** Lien de parenté, lu « a est … de b ». */
export type KinRole =
  | 'spouse' | 'partner' | 'parent' | 'child' | 'sibling' | 'grandparent' | 'grandchild' | 'uncle' | 'nephew' | 'cousin'
  | 'greatGrandparent' | 'greatGrandchild' | 'greatUncle' | 'greatNephew'
  | 'parentInLaw' | 'childInLaw' | 'siblingInLaw' | 'parentPartner' | 'partnerChild' | 'coparent';

export interface Relation {
  a: string;
  b: string;
  type?: 'family' | 'friend' | 'romantic' | 'colleague' | 'other';
  /** Ce que `a` est pour `b` : `parent` signifie que `a` est le parent de `b`. */
  role?: KinRole;
  /** Précision libre. Sert à l'explication. */
  link?: string;
  /** Degré de proximité, de 0 à 1 (0 par défaut). */
  closeness?: number;
  /** Qualité de la relation, de -1 à 1 (0 par défaut). */
  quality?: number;
  /** Conflit ou passif, de 0 à 1. */
  conflict?: number;
  /** Envie de rapprocher ces deux personnes, de 0 à 1. */
  bringTogether?: number;
}

/** « À côté » signifie sur un siège voisin, jamais en face. */
export type Constraint =
  | { kind: 'apart'; a: string; b: string }
  | { kind: 'together'; a: string; b: string }
  | { kind: 'seat'; guest: string; seat: number }
  /** Jamais en bout de table. Sans effet sur une table sans bout. */
  | { kind: 'notAtEnd'; guest: string }
  /**
   * Un des sièges de cette zone, par exemple une des tables. `label` : « à Table 2 ».
   * `table` distingue deux tables de même nom.
   */
  | { kind: 'zone'; guest: string; seats: number[]; label: string; table?: string };

/** Table d'un assemblage. `x` et `y` : centre, en centimètres. */
export type LayoutTable = { id: string; name: string; x: number; y: number } & (
  /** `across` : places en haut et en bas. `down` : places à gauche et à droite. */
  | { shape: 'rect'; across: number; down: number }
  /** `turned` : tournée d'un demi-siège. */
  | { shape: 'round'; seats: number; turned?: boolean }
);

interface SeatMarks {
  /** Sièges faciles d'accès. */
  accessibleSeats?: number[];
  /** Sièges proches de la cuisine. */
  kitchenSeats?: number[];
}

/**
 * Les sièges sont numérotés à partir de 0, dans le sens horaire vu de dessus.
 * Rectangle : haut (de gauche à droite), bout droit, bas (de droite à gauche),
 * bout gauche.
 */
export type TableSpec =
  | ({ shape: 'round'; seats: number } & SeatMarks)
  | ({ shape: 'rect'; top: number; bottom: number; left: 0 | 1; right: 0 | 1 } & SeatMarks)
  /** Plusieurs tables, collées ou non. Il peut y avoir plus de sièges que d'invités. */
  | ({ shape: 'layout'; tables: LayoutTable[]; /** Places retirées à la main. */ closed?: string[] } & SeatMarks);

export type Criterion =
  | 'interests' | 'extraversion' | 'age' | 'politics' | 'occupation' | 'socialClass' | 'sex';

export interface Settings {
  weights: Record<Criterion, number>;
  /** Le critère « sexe » ne compte que si l'on veut alterner. */
  alternateSex: boolean;
  /** Pénalité maximale pour un besoin pratique non satisfait. */
  needPenalty: number;
  /** Poids de la satisfaction de l'invité le moins bien placé. */
  lambda: number;
  /** Nombre de plans à renvoyer. */
  planCount: number;
  seed: number;
  /** Recherche exhaustive jusqu'à ce nombre de convives. */
  exhaustiveUpTo: number;
  annealing: { restarts: number; iterations: number; tStart: number; tEnd: number };
  /** Nombre d'essais au-delà duquel la faisabilité est dite indéterminée. */
  feasibilityBudget: number;
}

export interface Problem {
  guests: Guest[];
  relations?: Relation[];
  constraints?: Constraint[];
  table: TableSpec;
  settings?: Partial<Settings>;
  /**
   * Plan de départ, au format de `Plan.seats`. S'il respecte les contraintes, il reste
   * le premier plan rendu tant qu'aucun autre n'est strictement meilleur. Sinon il est ignoré.
   */
  start?: (string | null)[];
}

export interface Reason {
  criterion: Criterion | 'relation' | 'languages' | 'conflict' | 'bringTogether';
  /** Part de l'affinité due à ce critère, signée. */
  impact: number;
  label: string;
}

export interface NeighborExplanation {
  a: string;
  b: string;
  affinity: number;
  /** Raisons triées de la plus importante à la moins importante. */
  reasons: Reason[];
}

/** Deux personnes qui se parlent sans être côte à côte : en face, en diagonale ou un peu plus loin. */
export interface AcrossExplanation extends NeighborExplanation {
  /** Part de l'entente comptée dans le score, entre 0 et 1. */
  weight: number;
}

export interface UnmetNeed {
  guest: string;
  need: Need;
  /** Vrai si aucun siège de cette table ne peut répondre au besoin. */
  unavailable: boolean;
}

export interface Plan {
  /** `seats[s]` est l'identifiant de l'invité assis au siège `s`, ou `null` s'il reste libre. */
  seats: (string | null)[];
  score: number;
  /** Satisfaction u_i de chaque invité. */
  satisfaction: Record<string, number>;
  neighbors: NeighborExplanation[];
  /** De la plus proche à la plus lointaine. */
  across?: AcrossExplanation[];
  unmetNeeds: UnmetNeed[];
}

export type SolveResult =
  | { status: 'ok'; method: 'exhaustive' | 'annealing'; optimal: boolean; plans: Plan[] }
  | { status: 'impossible'; conflicts: Constraint[]; message: string }
  | { status: 'undetermined'; message: string };

/** Données d'entrée incohérentes (à distinguer de contraintes incompatibles). */
export class InputError extends Error {
  override name = 'InputError';
}
