/**
 * Parcours dans un vrai navigateur, sur le site construit :
 *   npm run build && npx vite preview --port 4200 &
 *   PLAYWRIGHT=/chemin/vers/un/projet URL=http://localhost:4200/ node e2e/shell.mjs
 * PLAYWRIGHT : dossier où `playwright-core` est installé. SHOTS : dossier des captures.
 */
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { chromium } = createRequire(join(process.env.PLAYWRIGHT ?? process.cwd(), 'package.json'))('playwright-core');
export const URL_ = process.env.URL ?? 'http://localhost:4200/';
const SHOTS = process.env.SHOTS;

let failed = 0;
export const ok = (name, value) => { if (!value) failed++; console.log(value ? 'ok  ' : 'FAIL', name); };
export const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium' });

/** Page neuve. Toute erreur de console et toute requête vers l'extérieur font échouer. */
export async function page(name, options = {}, prepare) {
  const context = await browser.newContext({ viewport: { width: 1360, height: 860 }, locale: 'fr-FR', ...options });
  if (prepare) await context.addInitScript(prepare.script, prepare.arg);
  const p = await context.newPage();
  p.setDefaultTimeout(5000);
  p.problems = [];
  p.on('pageerror', (e) => p.problems.push(e.message));
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) p.problems.push(m.text()); });
  p.on('request', (r) => { if (!r.url().startsWith(URL_) && !/^(data|blob):/.test(r.url())) p.problems.push(`requête : ${r.url()}`); });
  await p.goto(URL_);
  p.shot = (id) => (SHOTS ? p.screenshot({ path: join(SHOTS, `${name}-${id}.png`) }) : undefined);
  p.done = async () => { ok(`${name} : console vide`, p.problems.length === 0); if (p.problems.length) console.log('    ', p.problems); await context.close(); };
  return p;
}
export const example = async (p) => { await p.getByRole('button', { name: "Voir un repas d'exemple" }).click(); await p.getByRole('radio', { name: 'Plan 3' }).waitFor(); };
export const settled = (p) => p.waitForFunction(() => document.querySelector('.plan')?.getAttribute('aria-busy') === 'false');
/** Remplace le repas par un fichier importé. */
export async function load(p, dinner) {
  await p.locator('input[type=file]').setInputFiles({ name: 'repas.json', mimeType: 'application/json', buffer: Buffer.from(typeof dinner === 'string' ? dinner : JSON.stringify(dinner)) });
}
export const base = (names, more = {}) => ({
  version: 1, guests: names.map((name, i) => ({ id: `g${i + 1}`, name })), pairs: [], locks: [], shape: 'rect', ends: 2,
  accessibleSeats: [], kitchenSeats: [], useDerived: true, alternateSex: false,
  weights: { interests: 3, extraversion: 2, age: 2, politics: 2, occupation: 1, socialClass: 0.5, sex: 0.5 }, lambda: 1, seed: 1, ...more,
});
export const finish = async () => { await browser.close(); console.log(failed ? `${failed} échec(s)` : 'tout passe'); process.exit(failed ? 1 : 0); };
