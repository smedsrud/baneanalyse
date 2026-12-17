/**
 * Sidene med eksempeldataene: teksten på hver side skal være som i fasiten (e2e/__snapshots__).
 * Er en endring i teksten ment: `npm run test:sider -- -u` og se over diffen før commit.
 */
import { test, expect, loadDemo, go, snapName } from './app';

const GROUPS: Record<string, string[]> = {
  oversikt: ['/innsikt', '/favoritter', '/kalender', '/funnet', '/annet', '/egne'],
  profil: ['/profil', '/modell', '/innstillinger', '/rapport'],
  drag: ['/f200', '/f200/f200-3-0', '/cda', '/intervall/interval-1-22', '/serie/interval-1-6'],
  avspilling: ['/spill/1', '/spill/3'],
};

for (const [group, hashes] of Object.entries(GROUPS)) {
  test(`sidene: ${group}`, async ({ page }) => {
    await loadDemo(page);
    for (const h of hashes) await test.step(h, async () => { expect(await go(page, h)).toMatchSnapshot(snapName(h)); });
  });
}

test('eget merke', async ({ page }) => {
  await loadDemo(page, { seed: { 'tp.choices': { '': { marks: [{ id: 'm1', block: 1, a: 60, b: 150, label: 'Sprint' }] } } } });
  expect(await go(page, '/merket/m1')).toMatchSnapshot('merket-m1.txt');
});
