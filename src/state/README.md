# `src/state` : contrat pour les écrans

Un écran lit avec `useStore`, modifie avec `store.dispatch(label, action)`, et n'importe jamais un autre écran.
Les états sont immuables : ne jamais modifier un objet reçu.

```tsx
import { app } from '../state/instance.ts';
import { useStore } from '../state/cell.ts';
import * as actions from '../state/actions.ts';

const { store, solving, selection, notices, persistence } = app;

function GuestName({ id }: { id: string }) {
  const name = useStore(store, (s) => s.guests.find((g) => g.id === id)?.name ?? '');
  return <input value={name} onInput={(e) =>
    store.dispatch('Renommer un invité', actions.patchGuest(id, { name: e.currentTarget.value }), `guest:${id}:name`)} />;
}
```

## `cell.ts` : lire et surveiller

```ts
interface Readable<T> { get(): T; subscribe(listener: () => void): () => void }
interface Cell<T> extends Readable<T> { set(value: T): void }
createCell<T>(initial: T): Cell<T>
useStore<T>(source: Readable<T>): T
useStore<T, U>(source: Readable<T>, select: (value: T) => U): U
```

`store`, `store.history`, `solving`, `selection`, `notices` et `persistence.status` sont des `Readable`.
Le composant n'est redessiné que si la valeur choisie change (`Object.is`) : `select` doit renvoyer une valeur
simple ou un objet déjà présent dans l'état, pas un nouvel objet.

## `model.ts` : données

```ts
interface AppState { version: 1; guests: GuestEntry[]; pairs: Pair[]; locks: { guest: string; seat: number }[];
  shape: 'round' | 'rect'; ends: 0 | 1 | 2; layout?: { tables: LayoutTable[]; closed: string[] };
  accessibleSeats: number[]; kitchenSeats: number[]; useDerived: boolean; alternateSex: boolean;
  weights: Record<Criterion, number>; lambda: number; seed: number; last?: { guest: number; table: number } }
interface GuestEntry extends Guest { notAtEnd?: boolean; table?: string }
interface Pair extends Relation { rule?: 'together' | 'apart' }
interface Lost { locks: { guest: string; seat: number }[]; accessibleSeats: number[]; kitchenSeats: number[] }
type TableKind = 'rect' | 'square' | 'round'
LIMITS: { guests: 200; tables: 20; side: 30; round: 60; seats: 400 }

AUTO_TABLE: 'auto'                      // table unique, quand layout est absent
emptyState(): AppState
seatIds(s: AppState): string[]          // identifiant de chaque siège, dans l'ordre de plan.seats
seatingKey(s: AppState): string         // change si les personnes ou les sièges changent
tableSpec(s: AppState): TableSpec       // pour layoutTable(spec), le dessin
splitNames(text: string): string[]      // aperçu d'une liste collée
samePair(x, y): boolean
pairKey({ a, b }): string               // clé stable d'une paire, pour `key` ou un identifiant ouvert
```

`layout` absent : une seule table, ajustée au nombre d'invités. L'identifiant d'un siège dit son côté et son rang
(`rect:T2`, `round:O4`) : il reste le même quand un invité arrive ou part, alors que son numéro peut changer. Garder
l'identifiant, jamais le numéro, d'un rendu à l'autre. Ne pas découper cet identifiant dans un écran.
Les fonctions de modification de ce fichier (`addTable`, `resizeTable`…) sont internes : utiliser `actions.ts`.

## `actions.ts` : modifier

```ts
interface Step { state: AppState; lost: Lost; refused?: string }
type Action = (state: AppState) => Step

addGuests(text: string)                                  // un nom ou une liste collée
removeGuest(id: string)
patchGuest(id: string, patch: Partial<Omit<GuestEntry, 'id'>>)   // undefined efface ; table impose une table
patchPair(pair: Pair, patch?: Partial<Omit<Pair, 'a' | 'b'>>)    // crée ou modifie ; accepte une relation automatique
removePair(a: string, b: string)
setLock(seat: number, guest: string | undefined)
freezePlan(seats: readonly (string | null)[])              // « Figer le plan » : passer plan.seats
clearLocks()                                             // libérer toutes les places
markSeat(mark: 'accessibleSeats' | 'kitchenSeats', seat: number, on: boolean)
setShape(shape: 'round' | 'rect', ends?: 0 | 1 | 2)      // table unique
addTable(kind: TableKind)
moveTable(id: string, target: { x: number; y: number }, reach?: number)   // cm ; reach 0 au clavier
resizeTable(next: LayoutTable)                           // taille, forme, sens
renameTable(id: string, name: string)
removeTable(id: string)
singleTable()                                            // revenir à une seule table
toggleSlot(slot: string)                                 // retirer ou remettre une place
patchSettings(patch: Partial<Pick<AppState, 'weights' | 'lambda' | 'alternateSex' | 'useDerived'>>)
resetSettings()
raw(change: (s: AppState) => AppState)                   // cas non prévu ; ne pas renuméroter les sièges soi-même
describeLost(step): string | undefined                   // « Place réservée effacée : Zoé. »
```

Toutes renvoient une `Action`. Une action refusée laisse l'état intact et remplit `refused` (phrase à afficher).
Seule exception : `addGuests` ajoute ce qui tient et le dit dans `refused`.

```ts
const step = store.dispatch('Ajouter une table', actions.addTable('round'));
if (!app.report(step)) app.offerUndo('Table ajoutée.');
if (!step.refused) selection.select({ kind: 'table', id: step.state.layout!.tables.at(-1)!.id });
```

## `store.ts` et `history.ts` : état et annulation

```ts
interface Store extends Readable<AppState> {
  dispatch(label: string, action: Action, mergeKey?: string): Step;
  replace(label: string, state: AppState, mergeKey?: string): void;   // import, repas d'exemple
  undo(): string | undefined;  redo(): string | undefined;            // nom de l'étape touchée
  setSeed(seed: number): void;                                        // réservé à solving
  lastChange(): LastChange;                                           // réservé à solving
  history: Readable<{ undo?: string; redo?: string }>;                // absent : bouton désactivé
}
createStore(initial: AppState): Store
```

- 100 étapes. Des modifications de même `mergeKey` à moins de 1,5 s d'intervalle font une seule étape :
  en donner une à chaque champ de texte ou curseur, par exemple `guest:g3:name`. **Et seulement à ceux-là** : sa présence
  retarde aussi le calcul automatique de 600 ms, alors qu'une case, une liste ou un glissement se calcule aussitôt.
- Une action sans effet ne crée pas d'étape.
- Sélection, plan choisi, graine et numérotation des identifiants ne reviennent pas en arrière.

```tsx
const { undo } = useStore(store.history);
<button disabled={!undo} title={undo && `Annuler : ${undo}`} onClick={() => store.undo()}>Annuler</button>
```

`history.ts` (pur, inutile aux écrans) : `createHistory(present)`, `push(h, next, label, mergeKey?, now?)`, `undo(h)`, `redo(h)`.

## `derived.ts` : valeurs calculées

```ts
pairEntries(s): { pair: Pair; stored: boolean; derived: boolean }[]   // relations saisies et automatiques
derivedLinks(s): { links: DerivedLink[]; added: DerivedLink[] }
newLinks(previous, next): number             // relations automatiques apparues
capacity(s): { seats: number; missing: number; spare: number }
toProblem(s): Problem
solvingKey(s): string
seatIds, seatingKey, tableSpec               // repris de model.ts
```

`pairEntries` est mémorisé et renvoie le même tableau tant que les relations ne changent pas : `useStore(store, pairEntries)`
est permis. `capacity` renvoie un nouvel objet : l'appeler pendant le dessin.

## `solving.ts` : calcul

```ts
interface Solving extends Readable<SolvingView> {
  run(): void;                       // « Mettre à jour » ; sans effet si le résultat est à jour
  retry(): Promise<'better' | 'same' | 'cancelled' | 'failed'>;   // « Chercher un meilleur plan »
  cancel(): void;
  choosePlan(index: number): void;
  setAuto(auto: boolean): void;      // automatique par défaut
}
interface SolvingView {
  phase: 'idle' | 'waiting' | 'running'; auto: boolean;
  result: SolveResult | undefined;   // ok, impossible ou undetermined ; les deux derniers ont un message
  plans: readonly Plan[]; planIndex: number; plan: Plan | undefined;
  stale: boolean; provisional: boolean; needsUpdate: boolean;
  change: { id: number; reason: 'auto' | 'run' | 'retry'; moved: readonly string[]; quiet: boolean } | undefined;
  error: { kind: 'worker' | 'input'; message: string } | undefined;
  canRun: boolean; canRetry: boolean;
}
```

**Quoi dessiner.** Toujours `plan` s'il existe : `plan.seats[i]` est l'invité du siège `seatIds(state)[i]`, ou `null`.

| Champ | Sens | À montrer |
|---|---|---|
| `stale` | le plan ne tient pas compte des dernières modifications, ou les règles sont devenues impossibles | plan estompé si `result.status` n'est pas `ok` ; rien de particulier pendant un calcul |
| `provisional` | des places ont changé ; les gens sont reportés en attendant le calcul. `neighbors` et `unmetNeeds` sont vides, un nouvel invité n'est pas encore assis | les noms, sans liens ni nombre de points à surveiller |
| `needsUpdate` | rien ne sera recalculé tout seul : plan 2 ou 3 choisi, calcul annulé ou en erreur, mode explicite | « Mettre à jour » en action principale, qui appelle `run()` |
| `canRun` faux | aucun invité, ou il manque des places : voir `capacity(state).missing` | carte des places manquantes |

**Quand le calcul part.** Aussitôt après un changement discret ; 600 ms après la dernière frappe (`mergeKey`). Jamais tant
que le plan 2 ou 3 est choisi et que ses sièges existent. Si un invité ou une table s'ajoute, ce plan ne peut plus être
gardé tel quel : le calcul repart de lui.

**Ce qui ne relance aucun calcul.** Corriger un nom, une précision libre ou un nom de table (les raisons sont mises à jour),
et réserver à quelqu'un la place qu'il occupe déjà, donc `freezePlan(plan.seats)`. Les autres plans proposés qui ne
respectent pas la réservation sont retirés de `plans`.

**Stabilité.** Un calcul part du plan affiché et ne le remplace que par un plan strictement meilleur. `retry()` repart
au hasard. Même graine, même état et même départ donnent le même résultat.

**Annuler** rend le résultat affiché à cet état, plan choisi compris, pour les 100 derniers états. Le plan et le choix
survivent au rechargement. `change.moved` liste les invités présents avant et après dont l'entourage a changé, sans
compter les départs ni les arrivées. Le message « 4 invités ont changé de voisins. » est **déjà affiché** par `app` : ne pas le refaire.

Réserver une place garde le plan affiché et cherche d'autres plans en arrière-plan. S'il en existe un meilleur, il
devient le plan 1 et le plan affiché passe en 2 ou 3 : personne n'est déplacé.

`error.kind === 'worker'` : proposer de recharger la page.

```tsx
const { phase, needsUpdate } = useStore(solving);
{needsUpdate && <button onClick={() => solving.run()}>Mettre à jour</button>}
{phase === 'running' && <span>Calcul…</span>}
```

## `selection.ts` : ce que montre l'inspecteur

```ts
type Selection = { kind: 'none' } | { kind: 'seat'; slot: string } | { kind: 'table'; id: string } | { kind: 'guest'; id: string }
  | { kind: 'pair'; a: string; b: string } | { kind: 'detail' } | { kind: 'criteria' }
selection.select(selection: Selection): void;  selection.clear(): void
selectedSeat(state: AppState, selection: Selection): number | undefined
```

La sélection s'efface seule si son objet disparaît. Une place occupée se choisit par son invité (`guest`) ;
`seat` désigne une place libre. `pair` n'exige pas que la relation existe déjà.

La table unique se choisit par `{ kind: 'table', id: AUTO_TABLE }` (`'auto'`, exporté par `model.ts`), valide seulement
quand `layout` est absent. Quand un assemblage apparaît, la sélection passe à sa première table ; quand on revient à une
table unique, de la première table à `AUTO_TABLE`. Une autre table choisie s'efface. Aucune table d'un assemblage ne peut
s'appeler `auto`, y compris à l'import.

```ts
selection.select({ kind: 'seat', slot: seatIds(store.get())[3]! });
```

## `notices.ts` : messages passagers

```ts
notices.notify(text: string, options?: { tone?: 'info' | 'bad'; action?: { label: string; run: () => void }; duration?: number | null }): number
notices.dismiss(id: number): void
useStore(notices): readonly { id; text; tone; action? }[]    // trois au plus
app.offerUndo(text: string): void      // message avec « Annuler », retiré à la modification suivante ;
                                       // complété par « 4 invités ont changé de voisins. » après le calcul
app.report(step: Step): boolean        // affiche ce qui a été refusé ou effacé, s'il y a lieu
```

Six secondes par défaut ; un message avec un bouton reste affiché.

## `persistence.ts` : enregistrement

```ts
persistence.loaded: { state: AppState; repairs: string[]; raw?: string }   // à l'ouverture
persistence.status: Readable<SaveStatus>
type SaveStatus = { kind: 'saved' } | { kind: 'failed' }
  | { kind: 'blocked'; reason: 'unreadable' | 'repaired'; raw: string }
  | { kind: 'conflict'; raw: string | null }
persistence.overwrite(options?: { withoutBackup?: boolean }): boolean
persistence.takeOther(): boolean
persistence.eraseAll(): boolean
persistence.backups(): { key: string; raw: string }[]
```

Afficher un avertissement permanent tant que `status` n'est pas `saved` :

| État | Sens | À proposer |
|---|---|---|
| `failed` | le navigateur refuse d'écrire ; nouvel essai à chaque modification | exporter |
| `blocked` | données illisibles, ou réparées sans copie possible ; rien n'est écrit | télécharger `raw`, puis `overwrite()` |
| `conflict` | un autre onglet a enregistré autre chose ; rien n'est écrit | `takeOther()` ou `overwrite()` |

`overwrite()` copie d'abord ce qu'il remplace et renvoie `false`, sans rien écraser, si la copie est refusée.
N'utiliser `withoutBackup` qu'après avoir proposé le téléchargement.

**Deux onglets.** Un onglet sans modification en attente adopte ce que l'autre enregistre (étape annulable). Avant chaque
écriture, l'onglet vérifie que le contenu est celui qu'il connaît ; sinon il n'écrit rien et passe en `conflict`.
Vérifier puis écrire n'est pas atomique : deux écritures dans la même fraction de seconde peuvent encore se croiser.

**Tout effacer** retire `seat-m` et toutes les clés `seat-m:…`. `store.undo()` rend le repas tant que la page reste ouverte ;
les anciennes copies de sécurité, elles, sont perdues.

```ts
if (persistence.eraseAll()) app.offerUndo('Toutes les données ont été effacées.');
```

## `parse.ts` : import et format

```ts
parseDinner(json: string): { state: AppState; repairs: string[] }   // lève InputError si rien n'est lisible
parseState(json: string): AppState                                  // strict, pour les tests
```

```ts
const { state, repairs } = parseDinner(await file.text());
store.replace('Importer un repas', state);
```

Exporter : `JSON.stringify(store.get(), null, 2)`. Le format reste en version 1 ; `last` est un ajout facultatif.
Un changement incompatible demandera une version 2 : ajouter `MIGRATIONS[1]` et un fichier figé dans `tests/fixtures`.
Clés réservées pour plusieurs repas : `seat-m:index` et `seat-m:repas:<id>` ; `seat-m` deviendra le premier repas.

## `app.ts`, `instance.ts`, `worker-client.ts`

`instance.ts` exporte `app`, unique par onglet. Dans un test, créer la sienne :
`createApp({ storage?, events?, solver?, auto?, delay? }): App`. Voir `tests/state-helpers.ts`.

## `../text.ts` : textes

```ts
shorten(text: string, max = 11): string                       // ne coupe ni emoji ni lettre accentuée
count(n: number, one: string, many?: string, none?: string)   // « 1 place », « 3 places »
ofName(name: string): string                                  // « d'Yves », « de Yanis », « d'Hugo », « de Hassan »
graphemes(text: string): string[]
```
