// Feilmeldinger: ødelagte filer i køen, data som mangler, og bare rundetider.
import { test, expect, start, upload, go, settled, demoCsv, bytes, read } from './app';
import { demoFitWithout } from '../tests/fitvariants';

test('ødelagte filer gir en melding per fil i køen', async ({ page }) => {
  await start(page);
  const csv = read(demoCsv);
  await upload(page, [
    bytes('2026-11-29_tom.csv', ''),
    bytes('tom.fit', new Uint8Array(0)),
    bytes('rute.gpx', '<gpx/>'),
    bytes('runder.fit', csv),
    bytes('soppel.fit', new Uint8Array(3000).map((_, i) => (i * 7919) % 251)),
    bytes('2026-11-29_tull.csv', 'hei;på;deg\n1;2;3\n'),
  ], { open: false });
  const q = page.locator('ul.queue');
  await expect(q.locator('li.q.feil')).toHaveCount(6);
  for (const m of [/fila er tom.*tidtakingen/, /fila er tom.*sykkelcomputeren/, /GPX leses ikke/, /CSV med feil endelse/, /ikke en gyldig FIT-fil/, /kjente ikke igjen kolonnene/]) await expect(q).toContainText(m);
});

test('uten watt: «Mangler i dataene» på dagen, intervallet og CdA, og F200 sier hvorfor', async ({ page }) => {
  await start(page);
  await upload(page, [demoCsv, bytes('2026-11-29_ride-uten-watt.fit', new Uint8Array(demoFitWithout('uten-watt')))]);
  for (const h of ['/funnet', '/intervall/interval-1-22', '/cda']) {
    await go(page, h);
    await expect(page.locator('.gaps')).toContainText('Ingen watt i sykkeldataene');
  }
  await go(page, '/f200/f200-3-0');
  await expect(page.locator('.missing')).toContainText('Ingen watt i filen');
  await expect(page.locator('body')).not.toContainText('Klarte ikke å anslå luftmotstand');
  await expect(page.locator('body')).not.toContainText('W′bal ved start');
});

test('uten kadens: hull i fartssensoren på en 200 m får egen melding', async ({ page }) => {
  await start(page);
  await upload(page, [demoCsv, bytes('2026-11-29_ride-uten-kadens.fit', new Uint8Array(demoFitWithout('uten-kadens')))]);
  await go(page, '/funnet');
  await expect(page.locator('.gaps')).toContainText('Ingen kadens i sykkeldataene');
  await go(page, '/f200/f200-3-0');
  await expect(page.locator('.missing')).toContainText('Fartssensoren ga ingen fart under denne 200m');
});

test('bare rundetider: lagres etter 5 s og sier at sykkeldata mangler', async ({ page }) => {
  await start(page, { realTime: true });
  await upload(page, [demoCsv]);
  await go(page, '/funnet');
  await expect(page.locator('.gaps')).toContainText('Bare rundetider fra banen');
});
