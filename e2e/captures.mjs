/**
 * Refait les captures du README à partir de `docs/exemple.json`, sur le site construit :
 *   npm run build && npx vite preview --port 4200 &
 *   PLAYWRIGHT=/chemin/vers/un/projet URL=http://localhost:4200/ node e2e/captures.mjs
 * PLAYWRIGHT : voir `e2e/lib.mjs`. SHOTS : autre dossier de sortie.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { finish, load, ok, page, settled } from './lib.mjs';

const root = join(import.meta.dirname, '..');
const dinner = readFileSync(join(root, 'docs/exemple.json'), 'utf8');
const count = JSON.parse(dinner).guests.length;
const DESKTOP = { viewport: { width: 1360, height: 860 }, deviceScaleFactor: 2 };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };

/** Repas importé, plan calculé, sans message passager. */
async function open(name, options) {
  const p = await page(name, options);
  await load(p, dinner);
  await p.locator('.toast', { hasText: `${count} invités importés` }).waitFor();
  ok(`${name} : importé sans correction`, await p.getByText('avec des corrections').isVisible() === false);
  await p.getByRole('radio', { name: 'Plan 3' }).waitFor({ timeout: 9000 });
  await settled(p);
  // Le message d'import disparaît, le repas enregistré revient.
  await p.reload();
  await p.getByRole('radio', { name: 'Plan 3' }).waitFor({ timeout: 9000 });
  await settled(p);
  await p.evaluate(() => document.fonts.ready);
  return p;
}

async function shoot(p, file) {
  await p.mouse.move(0, 0);
  await p.waitForTimeout(400); // fin des transitions
  ok(`${file} : aucun message passager`, await p.locator('.toast').count() === 0);
  await p.screenshot({ path: join(process.env.SHOTS ?? join(root, 'docs/captures'), `${file}.png`) });
}
const seat = (p, name) => p.locator('.seat', { has: p.locator('.name', { hasText: new RegExp(`^${name}$`) }) });

const main = async () => {
  const p = await open('plan', DESKTOP);
  await shoot(p, 'plan');
  await seat(p, 'Claire').click();
  await p.getByRole('heading', { name: 'En face et en diagonale' }).waitFor();
  ok('invité : liens éloignés dessinés', await p.locator('.tie.far').count() >= 3);
  await shoot(p, 'invite');
  await p.done();
};
const dark = async () => {
  const p = await open('sombre', { ...DESKTOP, colorScheme: 'dark' });
  await shoot(p, 'sombre');
  await p.done();
};
const phone = async () => {
  const p = await open('telephone', PHONE);
  // Trois tables dépassent la largeur : montrer en entier celles de gauche.
  await p.locator('.plan-view').evaluate((el) => { el.scrollLeft = 0; });
  await shoot(p, 'telephone');
  await p.done();
};

await Promise.all([main, dark, phone].map((f) => f().catch((e) => ok(`${f.name} : ${e.message}`, false))));
await finish();
