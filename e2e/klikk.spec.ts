// Det som skjer når du trykker: rediger intervall, avspilling i 2D og i banen, tempoløp, sideflytting i feeden.
import { test, expect, loadDemo, start, upload, go, settled, ttFiles, demoCsv, demoFit } from './app';

test('rediger lengde på intervall', async ({ page }) => {
  await loadDemo(page);
  await go(page, '/intervall/interval-1-22');
  await page.getByRole('button', { name: 'Rediger lengde på intervall', exact: true }).click();
  expect(await settled(page)).toMatchSnapshot('intervall-rediger.txt');
});

test('avspilling: 2D og i banen', async ({ page }) => {
  await loadDemo(page);
  await go(page, '/spill/3');
  await page.getByRole('button', { name: '2D', exact: true }).click();
  expect(await settled(page)).toMatchSnapshot('spill-2d.txt');
  await page.getByRole('button', { name: 'I banen', exact: true }).click();
  expect(await settled(page)).toMatchSnapshot('spill-i-banen.txt');
});

test('tempoløp (500 m fra stående start)', async ({ page }) => {
  await start(page);
  await upload(page, ttFiles);
  for (const h of ['/tempo/tt-0-9', '/funnet', '/innsikt', '/cda']) await test.step(h, async () => {
    expect(await go(page, h)).toMatchSnapshot(`tempo-${h.replace(/\W+/g, '-').replace(/^-/, '')}.txt`);
  });
  await go(page, '/tempo/tt-0-9');
  await page.locator('label.ttsw').first().click();
  expect(await settled(page)).toMatchSnapshot('tempo-bryter.txt');
});

test('to treninger: feeden og kalenderen', async ({ page }) => {
  await start(page);
  await upload(page, [demoCsv, demoFit, ...ttFiles]);
  for (const h of ['/innsikt', '/kalender', '/favoritter']) await test.step(h, async () => {
    // Pulsen før start kan regnes før eller etter at makspulsen fra den andre treningen er lest inn (kjent kappløp, se todo.md)
    const t = (await go(page, h)).replace(/\(\d+ % av makspuls/g, '(… % av makspuls');
    expect(t).toMatchSnapshot(`to-${h.slice(1)}.txt`);
  });
});
