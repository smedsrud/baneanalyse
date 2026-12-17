/**
 * Felles for sidetestene: fast klokke, stopp ved feil i siden, laste eksempeldata eller egne filer, og vente til
 * siden har sluttet å endre seg før teksten sammenlignes.
 */
import { test as base, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/** Samme «nå» i alle tester (18.12.2026), så «i går», ukedager og kalender blir like hver gang. */
export const NOW = 1797600000000;

export const test = base.extend<{ errors: string[] }>({
  errors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await use(errors);
    expect(errors, 'feil i siden').toEqual([]);
  }, { auto: true }],
});
export { expect };

/** Fast Date.now. Med realTime: ekte klokke (køen venter 5 s på resten av filene, og det trenger en klokke som går). */
export async function start(page: Page, opts: { realTime?: boolean; seed?: Record<string, unknown> } = {}) {
  if (!opts.realTime) await page.addInitScript((now) => { Date.now = () => now; }, NOW);
  // Bluetooth finnes i Chromium på Mac, ikke på Linux (CI): ta den bort, så sidene er like overalt
  await page.addInitScript(() => { delete (Navigator.prototype as { bluetooth?: unknown }).bluetooth; });
  if (opts.seed) await page.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)); sessionStorage.setItem('seeded', '1'); } }, opts.seed);
  await page.goto('index.html#/last-opp');
}

/** Venter til teksten i siden er lik tre ganger på rad (analysen og grafene er ferdige). */
export async function settled(page: Page, sel = 'body'): Promise<string> {
  let last = '', same = 0;
  for (let i = 0; i < 60 && same < 3; i++) {
    await page.waitForTimeout(400);
    const t = await page.locator(sel).innerText();
    same = t === last ? same + 1 : 0;
    last = t;
  }
  return last;
}

export async function loadDemo(page: Page, opts: { seed?: Record<string, unknown> } = {}) {
  await start(page, opts);
  await page.getByRole('button', { name: 'Prøv med eksempeldata' }).click();
  await expect(page).toHaveURL(/#\/innsikt/);
  await settled(page);
}

type Upload = string | { name: string; buffer: Buffer };
// Alltid som innhold (Playwright godtar ikke stier og innhold blandet)
const asFile = (f: Upload) => (typeof f === 'string' ? { name: path.basename(f), mimeType: 'application/octet-stream', buffer: fs.readFileSync(f) } : { name: f.name, mimeType: 'application/octet-stream', buffer: f.buffer });

/** Last opp filer på opplastingssiden. open: trykk «Åpne ›» på første ferdige rad. */
export async function upload(page: Page, files: Upload[], opts: { open?: boolean } = { open: true }) {
  await page.locator('input[type=file][accept=".csv,.fit"]').setInputFiles(files.map(asFile));
  await expect(page.locator('ul.queue li.q').first()).toBeVisible({ timeout: 30_000 });
  // Hele køen ferdig før noe åpnes (ellers avhenger det av hvilken rad som ble ferdig først)
  await expect(page.locator('ul.queue li.q.venter, ul.queue li.q.analyserer')).toHaveCount(0, { timeout: 60_000 });
  if (opts.open) {
    await page.getByRole('button', { name: 'Åpne ›' }).first().click();
    await settled(page);
  } else await settled(page, 'ul.queue');
}

/** Gå til en side i appen (adressen uten #) og vent til den står stille. */
export async function go(page: Page, hash: string): Promise<string> {
  await page.evaluate((h) => { location.hash = h; }, '#' + hash);
  return settled(page);
}

export const DEMO = path.resolve('public/demo');
export const DATA = path.resolve('tests/data');
export const demoCsv = path.join(DEMO, '2026-11-29_sporthive.csv');
export const demoFit = path.join(DEMO, '2026-11-29_ride.fit');
export const ttFiles = [path.join(DATA, '2026-12-06_tt-ride.fit'), path.join(DATA, '2026-12-06_tt-sporthive.csv')];
export const bytes = (name: string, data: string | Uint8Array | ArrayBuffer) => ({ name, buffer: Buffer.from(typeof data === 'string' ? data : data instanceof ArrayBuffer ? new Uint8Array(data) : data) });
export const read = (f: string) => fs.readFileSync(f, 'utf8');

/** Navn på fasitfila for en adresse: /f200/f200-3-0 → f200-f200-3-0.txt */
export const snapName = (hash: string) => (hash.replace(/[^A-Za-z0-9æøåÆØÅ]+/g, '-').replace(/^-|-$/g, '') || 'start') + '.txt';
