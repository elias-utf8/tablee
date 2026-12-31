# Kit et dessin du plan

Tout s'importe de `src/ui/kit/index.ts` et `src/ui/plan/index.ts`. Styles : `import './styles/index.css'` dans `main.tsx` (police comprise), à la place de `styles.css`. Ne pas charger les deux.

Galerie : `npm run dev`, puis `/gallery.html` (`?kit`, `?cas=30 ronde&compact&liens&noms=longs&theme=dark`). Elle n'est pas dans le site construit.

## Règles
- Vert plein : l'action principale de l'écran ou ce qui est sélectionné. Laiton : place réservée.
- Chaque écran a son fichier de styles : `shell`, `guests`, `relations`, `inspector`, `criteria`, `solve` (`.css`), déjà importés. N'y mettre que de la disposition ; couleurs et espaces viennent des jetons (`tokens.css`).
- Seuils : `max-width: 719px` pour le téléphone, `max-width: 1100px` pour l'écran moyen. `--control` passe de 36 à 44 px au doigt.
- Classes utiles : `.floating` (dock, carte posée sur le plan), `.value.good|bad|neutral` (entente en mots), `.muted`, `.small`, `.num`, `.visually-hidden`.
- Donner `key={invité}` aux formulaires : une saisie refusée ne doit pas suivre d'un invité à l'autre.
- Un gestionnaire global d'Échap doit ignorer les événements `defaultPrevented`. Menus et dialogues arrêtent aussi la propagation.

## Commandes
```tsx
<Button variant="primary" busy={busy} onClick={run}>Mettre à jour</Button>
<IconButton icon="undo" label="Annuler" disabled={!canUndo} onClick={undo} />
<Icon name="lock" tone="brass" label="Place réservée" />
<Menu variant="primary" caret align="end" items={[
  { label: 'Imprimer', icon: 'print', onSelect: () => window.print() },
  null,
  { heading: 'Apparence' },
  { label: 'Sombre', radio: true, checked: theme === 'dark', onSelect: () => setTheme('dark') },
]}>Exporter</Menu>
<Segmented label="Plans proposés" value={plan} options={[[0, 'Plan 1'], [1, 'Plan 2']]} onChange={setPlan} />
<Tabs name="listes" label="Listes" value={tab} tabs={[{ id: 'guests', label: 'Invités', count: 8 }]} onChange={setTab} />
<TabPanel name="listes" tab={tab}>…</TabPanel>
```
- `Button` : `variant` primary, secondary (défaut) ou quiet ; `danger`, `busy` (ignore les clics, garde le focus), `icon`, `iconEnd`, `wide`, `ref`, et les attributs d'un `button`.
- `IconButton` : `icon`, `label` obligatoire, `variant` (quiet par défaut), `danger`, `ref`.
- `Icon` : `name` (voir `IconName`), `label` seulement si l'icône porte une information, `tone` brass, bad ou muted.
- `Menu` : `items` (`null` : séparateur ; `{ heading }` ; sinon `label`, `onSelect`, `icon`, `hint`, `danger`, `disabled`, `checked`, `radio`), `children` ou `icon` + `label`, `variant`, `caret`, `align`, `disabled`. Le focus revient au bouton avant `onSelect`.
- `Segmented` : `label`, `value`, `options`, `onChange`, `fill`, `disabled`. Les flèches changent la valeur.

## Champs
```tsx
<TextInput label="Nom" value={name} onChange={setName} error={name ? undefined : 'Indiquez un nom.'} inline />
<NumberInput label="Âge" value={age} min={0} max={150} onChange={setAge} />
<ListInput label="Intérêts" value={interests} onChange={setInterests} placeholder="cuisine, vélo" />
<Choice label="Tempérament" value={t} options={[[0, 'Réservé'], [1, 'Extraverti']]} empty="Non renseigné" onChange={setT} />
<Check label="Facile d'accès" checked={on} onChange={setOn} help="…" />
<Slider label="Âge" value={w} max={5} step={0.5} format={(v) => mots(v)} onChange={setW} />
<Stepper label="Places autour" value={n} min={1} max={30} onChange={setN} />
<Field label="Autre" help="…">{(ids) => <input class="input" {...ids} />}</Field>
```
- Communs : `label`, `help`, `error`, `hideLabel`, `inline` (libellé à gauche).
- `TextInput` : aussi `multiline`, `onEnter`, `onBlur`, `placeholder`, `disabled`, `inputMode`, `inputRef`, `end` (bouton dans le champ).
- `NumberInput` : une valeur refusée reste visible avec son erreur et n'appelle pas `onChange`. Champ vide : `undefined`. `integer` vrai par défaut.
- `ListInput` et `NumberInput` suivent `value` si elle change ailleurs, sans gêner la frappe.
- `Choice` : sans `empty`, un choix est obligatoire ; une valeur hors liste reste affichée.

## Contenu
```tsx
<ListRow title="Bernard" meta="71 ans, histoire" selected onSelect={open} icon={<Icon name="lock" tone="brass" label="Place réservée" />} end={<IconButton icon="close" label="Retirer" />} />
<Tag onRemove={remove} removeLabel="Retirer Entend mal">Entend mal</Tag>
<Message tone="bad" title="Il manque 2 places" action={<Button variant="quiet">Agrandir</Button>}>…</Message>
<EmptyState title="Qui vient dîner ?" actions={<Button variant="primary">Placer 8 invités</Button>}>…</EmptyState>
```
`ListRow` accepte `buttonRef` pour y placer le focus.

## Surfaces
```tsx
<Panel key={id} title="Bernard" subtitle="Place 3" onClose={close} actions={<Menu … />}>
  <PanelSection title="Profil" action={…}>…</PanelSection>
</Panel>
<Sheet label="Détails de Bernard" onClose={close} onResize={setCovered}><Panel …/></Sheet>
<Dialog open={open} title="Tout effacer ?" onClose={close} actions={<><Button onClick={close}>Garder mes données</Button><Button variant="primary" danger onClick={clear}>Tout effacer</Button></>}>…</Dialog>
```
- `Panel` et `Sheet` rendent le focus à leur fermeture. `Panel autoFocus` place le focus sur le titre.
- `Sheet` : non modale. `onResize` donne la hauteur couverte, à passer à `PlanView` (`insets.bottom`). Poser `--sheet-bottom` à la hauteur de la navigation du bas.
- `Dialog` : la première action reçoit le focus, y mettre celle qui est sans risque.

## Messages
`<Toaster />` une seule fois, à la racine. Puis, de n'importe où :
```ts
toast({ text: '4 invités ont changé de voisins.', action: { label: 'Annuler', onSelect: undo } });
announce('Plan à jour'); // lu, pas affiché
```
Avec une action, le message reste ; sinon 6 s (`duration` pour changer). Marquer `data-toast-avoid` le dock et la navigation du bas : le message se pose au-dessus. `Sheet` l'est déjà. Ne pas annoncer pendant qu'un `Dialog` est ouvert.

`applyTheme('system' | 'light' | 'dark')` pose `data-theme` ; l'enregistrer revient à l'appelant.

## PlanView
```tsx
<PlanView spec={spec} plan={plan} names={new Map(guests.map((g) => [g.id, g.name]))} locks={locks}
  selectedSeat={seat} selectedTable={table} showAllLinks={all} dimmed={blocked} busy={busy} compact={phone}
  insets={{ top: 52, bottom: 64 }} onSelectSeat={…} onSelectTable={…} onMoveTable={…} onRestoreSeat={…} />
```
Remplit son parent, qui doit avoir une hauteur. Props :
- `spec`, `plan` (sans lui, les places montrent leur numéro), `names`, `locks` (`{ seat, guest }[]`), `accessibleSeats`, `kitchenSeats` (défaut : ceux de `spec`).
- `selectedSeat`, `selectedTable`. La table unique s'appelle `AUTO_TABLE`. Les rappels reçoivent `undefined` quand on touche à nouveau ce qui est choisi.
- `showAllLinks` (montrer alors `<LinkKey />` ; chaque trait porte sa note, omise si elle couvrait un nom), `dimmed`, `busy`, `compact`, `insets` (pixels couverts par des commandes flottantes).
- `onMoveTable(id, target, reach)` : `target` en centimètres dans le plan enregistré, même si la vue est tournée. Passer `reach` à `moveTable` / `snapTable`. Sans ce rappel, les tables ne bougent pas.
- `onRestoreSeat(slot)` : place retirée, proposée quand sa table est choisie.

Clavier : Tab va d'une table à l'autre puis aux places (un seul arrêt). Sur une table, les flèches la déplacent de 10 cm. Sur une place, les flèches vont à la place voisine, Page suiv. et Page préc. suivent l'ordre, Début et Fin vont aux extrémités. Entrée choisit. Échap abandonne un glissement.

`planSvg(spec, names[])` : image à exporter, noms entiers. L'impression (`window.print()`, Ctrl+P) sort la même image, seule, tant qu'un `PlanView` est affiché. `toneOf(affinity)` : `good`, `bad` ou `neutral`.
