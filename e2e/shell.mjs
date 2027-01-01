import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { exampleState } from '../tests/example.ts';
import { base, example, finish, load, ok, page, settled, URL_ } from './lib.mjs';

const more = (p) => p.getByRole('button', { name: "Plus d'actions" }).click();
const toast = (p) => p.locator('.toast');
const names = (p) => p.locator('.seat').evaluateAll((all) => all.map((s) => s.getAttribute('aria-label')));
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

const desktop = async () => {
  const p = await page('bureau');
  ok('première visite : bouton inactif sans nom', await p.getByRole('button', { name: 'Placer les invités' }).isDisabled());
  await p.getByLabel('Prénoms des invités').fill('Ana, Bob, Cléo, Dan');
  ok('aperçu des noms sur la table', await p.locator('.first-plan .name', { hasText: 'Cléo' }).count() === 1);
  await p.getByRole('button', { name: 'Placer 4 invités' }).click();
  await p.getByText('Ces plans se valent').waitFor();
  ok('invités placés, focus gardé dans la page', await p.evaluate(() => document.activeElement !== document.body));
  await p.reload();
  await p.getByText('Ces plans se valent').waitFor();
  ok('enregistré', (await names(p)).some((n) => n.includes('Ana')));

  await more(p);
  await p.getByRole('menuitem', { name: "Charger le repas d'exemple" }).click();
  await p.getByRole('radio', { name: 'Plan 3' }).waitFor({ timeout: 9000 });
  ok('remplacement annulable', await toast(p).getByRole('button', { name: 'Annuler' }).isVisible());
  await p.shot('exemple');
  // La suite se fait sur un petit repas, à une seule table.
  await load(p, exampleState());
  await p.getByText('1 point à surveiller').waitFor();

  // Sélection
  const first = p.locator('.seat').first();
  await first.click();
  ok('place occupée : invité choisi', await first.getAttribute('aria-pressed') === 'true' && await p.locator('.inspector').isVisible());
  await p.keyboard.press('Escape');
  ok('Échap ferme', await p.locator('.inspector').count() === 0);
  await p.locator('.plan-table').click();
  ok('table unique choisie', await p.locator('.plan-table').getAttribute('aria-pressed') === 'true');
  await p.keyboard.press('Escape');

  // Plans, détail, attente d'un accord
  await p.getByRole('radio', { name: 'Plan 2' }).click();
  await p.getByText('à surveiller').click();
  ok('détail : score et comparaison', /Score \d,\d\d/.test(await p.locator('.inspector').innerText()) && await p.getByText(/changent? de voisins\. Score/).isVisible());
  await p.shot('detail');
  await p.getByRole('button', { name: 'Critères de placement' }).click();
  await p.getByLabel('Âge').press('End');
  await p.getByRole('button', { name: 'Mettre à jour' }).waitFor();
  ok('plan 2 : attend un accord, Exporter devient secondaire', await p.locator('.top .btn-primary').count() === 0 && await p.getByRole('radio', { name: 'Plan 2' }).getAttribute('aria-checked') === 'true');
  await p.shot('mettre-a-jour');
  await p.getByRole('button', { name: 'Mettre à jour' }).click();
  await p.getByRole('button', { name: /à surveiller|Détail/ }).waitFor();
  await p.getByLabel('Alterner femmes et hommes').check();
  ok("alternance : son importance n'apparaît qu'alors", await p.getByLabel("Importance de l'alternance").isVisible());
  await p.getByRole('button', { name: 'Rétablir les valeurs de départ' }).click();
  ok('critères rétablis', !await p.getByLabel('Alterner femmes et hommes').isChecked());
  await settled(p);

  // Clavier : annuler et rétablir
  await p.keyboard.press('Escape');
  await p.keyboard.press('Control+z');
  await p.getByRole('button', { name: 'Critères de placement' }).click();
  ok('Ctrl+Z', await p.getByLabel('Alterner femmes et hommes').isChecked());
  await p.keyboard.press('Control+Shift+z');
  ok('Ctrl+Maj+Z', !await p.getByLabel('Alterner femmes et hommes').isChecked());
  await p.keyboard.press('Control+z');
  await p.keyboard.press('Control+y');
  ok('Ctrl+Y', !await p.getByLabel('Alterner femmes et hommes').isChecked());
  await p.keyboard.press('Escape');

  // Figer, puis libérer
  await settled(p);
  await p.getByRole('button', { name: /à surveiller|Détail/ }).click();
  await p.getByRole('button', { name: 'Figer le plan' }).click();
  ok('plan figé', (await names(p)).every((n) => n.includes('place réservée')));
  await p.getByRole('button', { name: 'Libérer toutes les places' }).click();
  ok('places libérées', (await names(p)).every((n) => !n.includes('place réservée')));

  // Tables
  await p.getByRole('button', { name: 'Table', exact: true }).click();
  await p.getByRole('menuitem', { name: 'Ronde' }).click();
  ok('table ajoutée et choisie', await p.locator('.plan-table').count() === 2 && await p.locator('.plan-table[aria-pressed=true]').count() === 1);
  await settled(p);
  await p.locator('.seat.empty').first().click();
  ok('place libre choisie', await p.locator('.seat.empty[aria-pressed=true]').count() === 1);
  await p.shot('tables');
  const round = p.locator('.plan-table').nth(1);
  const box = await round.boundingBox();
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await p.mouse.move(at.x, at.y);
  await p.mouse.down();
  await p.mouse.move(at.x + 90, at.y + 70, { steps: 5 });
  await p.mouse.up();
  const tables = () => p.evaluate(() => JSON.parse(localStorage.getItem('seat-m')).layout.tables[1]);
  const moved = await tables();
  await round.focus();
  await p.keyboard.press('ArrowRight');
  ok('table déplacée à la souris, puis de 10 cm au clavier', Math.abs((await tables()).x - moved.x - 10) < 0.5);
  await settled(p);

  // Ententes, exports
  await more(p);
  ok('toutes les ententes, avec légende et notes', await p.locator('.plan.show-all').isVisible() && await p.locator('.link-key').isVisible() && /^[+−]?\d,\d$/.test(await p.locator('.tie .note text').first().textContent()));
  ok('score de chaque plan', await p.locator('.dock .segmented small').count() === 3);
  await p.getByRole('menuitemcheckbox', { name: 'Ententes et notes sur le plan' }).click();
  ok('ententes masquées sur demande', !await p.locator('.plan.show-all').isVisible());
  await p.getByRole('button', { name: 'Exporter' }).click();
  await p.shot('exporter');
  const [svg] = await Promise.all([p.waitForEvent('download'), p.getByRole('menuitem', { name: /Image du plan/ }).click()]);
  const drawing = readFileSync(await svg.path(), 'utf8');
  ok('image : tous les noms, ni score ni entente', ['Hélène', 'Bernard', 'Sofia', 'Marc', 'Inès', 'Tom', 'Grace', 'Yanis'].every((n) => drawing.includes(n)) && !/score|entente|<path|\d,\d/i.test(drawing));
  await p.getByRole('button', { name: 'Exporter' }).click();
  const [json] = await Promise.all([p.waitForEvent('download'), p.getByRole('menuitem', { name: /Sauvegarde complète/ }).click()]);
  const saved = readFileSync(await json.path(), 'utf8');
  await p.evaluate(() => { window.printed = 0; window.print = () => { window.printed++; }; });
  await p.getByRole('button', { name: 'Exporter' }).click();
  await p.getByRole('menuitem', { name: 'Imprimer' }).click();
  ok('imprimer', await p.evaluate(() => window.printed) === 1);
  await p.emulateMedia({ media: 'print' });
  await p.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  ok('page imprimée : le plan seul', await p.locator('.plan-print svg').isVisible() && !await p.locator('.top').isVisible());
  await p.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await p.emulateMedia({ media: 'screen' });

  // Effacer, annuler, importer
  await more(p);
  await p.getByRole('menuitem', { name: 'Tout effacer' }).click();
  ok('le focus est sur le choix sans risque', await p.evaluate(() => document.activeElement.textContent) === 'Garder mes données');
  await p.shot('effacer');
  await p.getByRole('button', { name: 'Tout effacer' }).click();
  ok('tout est effacé', await p.getByText('Qui vient dîner ?').isVisible() && await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('seat-m')).length) === 0);
  await toast(p).getByRole('button', { name: 'Annuler' }).click();
  ok('effacement annulé', await p.locator('.seat').count() > 8);
  await load(p, saved);
  await toast(p).getByText('8 invités importés.').waitFor();
  ok('import fidèle', isDeepStrictEqual(JSON.parse(await p.evaluate(() => localStorage.getItem('seat-m'))), JSON.parse(saved)));
  await load(p, 'pas du json');
  await p.waitForFunction(() => !document.querySelector('.toast')?.textContent.includes('importés'));
  ok('fichier illisible : dit, sans rien perdre', await p.locator('.seat').count() > 8);
  await load(p, { ...base(['Ana', 'Bob']), locks: [{ guest: 'g9', seat: 0 }] });
  ok('import réparé : corrections listées', await p.getByText('Un verrou invalide a été retiré.').isVisible());
  await p.getByRole('button', { name: 'Continuer' }).click();
  await more(p);
  await p.getByRole('menuitem', { name: 'Confidentialité' }).click();
  await p.shot('confidentialite');
  await p.keyboard.press('Escape');
  ok('dialogue fermé par Échap', await p.locator('dialog[open]').count() === 0);

  // Thème
  await more(p);
  await p.getByRole('menuitemradio', { name: 'Sombre' }).click();
  await p.reload();
  ok('thème mémorisé', await p.evaluate(() => document.documentElement.dataset.theme) === 'dark');
  await p.done();
};

const blocks = async () => {
  const p = await page('blocage');
  await load(p, base(['Ana', 'Bob', 'Cléo', 'Dan', 'Elsa', 'Fred']));
  await p.getByText('Ces plans se valent').waitFor();
  const pairs = ['g2', 'g3', 'g4'].map((b) => ({ a: 'g1', b, rule: 'together' }));
  await load(p, base(['Ana', 'Bob', 'Cléo', 'Dan', 'Elsa', 'Fred'], { pairs }));
  await p.getByRole('heading', { name: 'Ces 3 règles ne peuvent pas aller ensemble' }).waitFor();
  ok('ancien plan estompé', await p.locator('.plan.dimmed').isVisible() && (await names(p)).some((n) => n.includes('Ana')));
  await p.shot('regles');
  await p.getByRole('button', { name: 'Exporter' }).click();
  ok('image refusée tant que les règles sont impossibles', await p.getByRole('menuitem', { name: /Image du plan/ }).getAttribute('aria-disabled') === 'true');
  await p.keyboard.press('Escape');
  await p.getByRole('button', { name: 'Retirer : Ana et Bob toujours côte à côte' }).click();
  await p.locator('.dock').waitFor();
  ok('règle retirée, plan retrouvé, focus gardé', await p.evaluate(() => document.activeElement !== document.body));
  await toast(p).getByRole('button', { name: 'Annuler' }).click();
  await p.locator('.block-card').waitFor();
  ok('règle remise', await p.locator('.rules li').count() === 3);

  const many = Array.from({ length: 12 }, (_, i) => `P${i + 1}`);
  const apart = [];
  for (let i = 1; i <= 12; i++) for (let j = i + 1; j <= 12; j++) if ((i * 7 + j * 3) % 10 < 8) apart.push({ a: `g${i}`, b: `g${j}`, rule: 'apart' });
  await load(p, base(many, { pairs: apart }));
  await p.locator('.block-card details').waitFor({ timeout: 9000 });
  ok('cinq règles au plus, le reste replié', await p.locator('.rules > ul li').count() === 5 && !await p.locator('.rules details li').first().isVisible());
  await p.shot('regles-nombreuses');

  // Seize personnes presque toutes incompatibles : le calcul renonce.
  let x = 7;
  const random = () => (x = (x * 16807) % 2147483647) / 2147483647;
  const hard = [];
  for (let i = 1; i <= 16; i++) for (let j = i + 1; j <= 16; j++) if (random() < 0.8) hard.push({ a: `g${i}`, b: `g${j}`, rule: 'apart' });
  await load(p, base(Array.from({ length: 16 }, (_, i) => `P${i + 1}`), { pairs: hard }));
  await p.getByRole('heading', { name: 'Aucun plan trouvé dans le temps imparti' }).waitFor({ timeout: 9000 });
  await p.shot('indetermine');

  const layout = { tables: [{ id: 't1', name: 'Salon', x: 0, y: 0, shape: 'rect', across: 1, down: 1 }], closed: [] };
  await load(p, base(['Ana', 'Bob', 'Cléo', 'Dan', 'Elsa', 'Fred'], { layout }));
  await p.getByRole('heading', { name: 'Il manque 2 places' }).waitFor();
  await p.shot('places-manquantes');
  await p.getByRole('button', { name: 'Agrandir' }).click();
  await p.locator('.dock').waitFor();
  ok('table agrandie', await p.locator('.seat').count() >= 6);
  await p.keyboard.press('Control+z');
  await p.locator('.block-card').getByRole('button', { name: 'Ajouter une table' }).click();
  await p.getByRole('menuitem', { name: 'Ronde' }).click();
  await p.locator('.dock').waitFor();
  ok('ou table ajoutée', await p.locator('.plan-table').count() === 2);
  await p.done();
};

const saving = async () => {
  // Écriture refusée
  let p = await page('refus', {}, { script: () => { Storage.prototype.setItem = () => { throw new DOMException('plein', 'QuotaExceededError'); }; } });
  await example(p);
  ok('refus d’écrire : bandeau et statut', await p.getByText("Le navigateur refuse l'écriture").isVisible() && await p.getByText('Non enregistré').isVisible());
  await p.shot('bandeau');
  const [file] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Télécharger une sauvegarde' }).click()]);
  ok('sauvegarde proposée', file.suggestedFilename() === 'tablee.json');
  await p.done();

  // Données illisibles
  p = await page('illisible', {}, { script: () => { if (!sessionStorage.done) { sessionStorage.done = 1; localStorage.setItem('seat-m', '{cassé'); } } });
  await example(p);
  ok('illisible : rien n’est écrasé', await p.evaluate(() => localStorage.getItem('seat-m')) === '{cassé');
  await p.getByRole('button', { name: 'Remplacer par ce repas' }).click();
  await p.locator('.banner').waitFor({ state: 'detached' });
  ok('remplacé après copie', await p.evaluate(() => localStorage.getItem('seat-m:copie-1')) === '{cassé' && (await p.evaluate(() => localStorage.getItem('seat-m'))).includes('Suzanne'));
  await p.done();

  // Réparations à l'ouverture
  const broken = JSON.stringify({ ...base(['Ana', 'Bob']), locks: [{ guest: 'g9', seat: 0 }] });
  p = await page('reparation', {}, { script: (raw) => { if (!localStorage.getItem('seat-m')) localStorage.setItem('seat-m', raw); }, arg: broken });
  await p.getByRole('button', { name: 'Voir les corrections' }).click();
  ok('corrections listées', await p.getByText('Un verrou invalide a été retiré.').isVisible());
  const [raw] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: "Télécharger l'original" }).click()]);
  ok('original téléchargé tel quel', readFileSync(await raw.path(), 'utf8') === broken);
  await p.done();

  // Deux onglets
  p = await page('conflit');
  await example(p);
  const disturb = (names) => p.evaluate((text) => { localStorage.setItem('seat-m', text); }, JSON.stringify(base(names)));
  const change = async () => { await p.getByRole('button', { name: 'Critères de placement' }).click(); await p.getByLabel('Alterner femmes et hommes').click(); };
  await disturb(['Zoé', 'Léo']);
  await change();
  await p.getByText('Un autre onglet a modifié ce repas.').waitFor();
  await p.shot('conflit');
  await p.getByRole('button', { name: 'Garder celle-ci' }).click();
  await p.locator('.banner').waitFor({ state: 'detached' });
  ok('garder celle-ci', (await p.evaluate(() => localStorage.getItem('seat-m'))).includes('Suzanne'));
  await p.keyboard.press('Escape');
  await disturb(['Zoé', 'Léo']);
  await change();
  await p.getByRole('button', { name: "Prendre l'autre version" }).click();
  await p.waitForFunction(() => document.querySelectorAll('.seat').length === 2);
  ok("prendre l'autre", (await names(p)).join().includes('Zoé'));
  await p.done();
};

const crash = async () => {
  const dinner = JSON.stringify(base(['Ana', 'Bob']));
  // Un navigateur auquel il manque une fonction dont le dessin a besoin.
  const p = await page('panne', {}, { script: (raw) => { localStorage.setItem('seat-m', raw); delete window.ResizeObserver; }, arg: dinner });
  await p.getByRole('heading', { name: "L'application s'est arrêtée" }).waitFor();
  await p.shot('arret');
  const [file] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Télécharger mes données' }).click()]);
  ok('panne : données récupérées, rien d’effacé', readFileSync(await file.path(), 'utf8') === dinner && await p.evaluate(() => localStorage.getItem('seat-m')) === dinner);
  p.problems = p.problems.filter((m) => !m.includes('ResizeObserver'));
  await p.done();
};

const medium = async () => {
  const p = await page('moyen', { viewport: { width: 1024, height: 768 }, colorScheme: 'dark' });
  await example(p);
  await settled(p);
  await p.shot('plan');
  await p.getByRole('button', { name: 'Critères de placement' }).focus();
  await p.keyboard.press('Enter');
  ok('le panneau remplace la liste', await p.locator('.inspector').isVisible() && !await p.locator('.side').isVisible());
  await p.waitForFunction(() => document.activeElement?.textContent === 'Critères de placement');
  await p.shot('criteres');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(100);
  ok('la liste revient, avec le focus', await p.locator('.side').isVisible() && await p.evaluate(() => document.activeElement.textContent) === 'Critères de placement');
  await p.done();
};

const phone = async () => {
  const p = await page('telephone', PHONE);
  await example(p);
  await settled(p);
  const wide = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  ok('pas de débordement, dessin tourné', await wide() && await p.locator('.plan-view[data-turned]').count() === 1);
  const small = () => p.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.getClientRects().length && !b.closest('.plan'))
    .map((b) => [b.textContent || b.ariaLabel, b.getBoundingClientRect()]).filter(([, r]) => r.height < 39.5 || r.width < 39.5).map(([t]) => t));
  ok('cibles assez grandes', (await small()).length === 0);
  await p.locator('.seat').nth(2).tap();
  await p.locator('.sheet').waitFor();
  await p.waitForTimeout(300);
  ok('feuille ouverte, place visible au-dessus', await p.evaluate(() => document.querySelector('.seat[aria-pressed=true]').getBoundingClientRect().bottom <= document.querySelector('.sheet').getBoundingClientRect().top));
  await p.keyboard.press('Escape');
  await p.getByRole('button', { name: 'Invités', exact: true }).tap();
  ok('liste', await p.locator('.side').isVisible() && !await p.locator('.canvas').isVisible());
  await p.shot('liste');
  await p.getByRole('button', { name: 'Critères', exact: true }).tap();
  await p.locator('.sheet').waitFor();
  ok('critères, plan visible', await p.locator('.canvas').isVisible());
  await p.getByRole('button', { name: 'Plan', exact: true }).tap();
  ok('retour au plan', await p.locator('.sheet').count() === 0 && await p.locator('.dock').isVisible());
  await more(p);
  ok('menu dans l’écran', await wide());
  await p.keyboard.press('Escape');
  await p.done();
};

console.log(URL_);
await Promise.all([desktop, blocks, saving, crash, medium, phone].map((f) => f().catch((e) => ok(`${f.name} : ${e.message.split('\n').slice(0, 4).join(' | ')} ${e.stack.match(/shell\.mjs:\d+/)?.[0]}`, false))));
await finish();
