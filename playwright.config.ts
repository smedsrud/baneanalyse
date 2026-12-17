import { defineConfig, devices } from '@playwright/test';

/**
 * Sidetestene: appen bygges (npm run build) og serveres med vite preview, og hver test laster eksempeldataene
 * og sammenligner sideteksten med fasiten i e2e/__snapshots__. Kjør med `npm run test:sider`.
 * Lokalt kan en installert Chrome brukes: CHROME_PATH=/usr/bin/google-chrome.
 */
const chrome = process.env.CHROME_PATH;

export default defineConfig({
  testDir: 'e2e',
  snapshotPathTemplate: '{testDir}/__snapshots__/{testFilePath}/{projectName}/{arg}{ext}',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 2,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  webServer: { command: 'npx vite preview --host 127.0.0.1 --port 4173 --strictPort', url: 'http://127.0.0.1:4173/', reuseExistingServer: !process.env.CI },
  use: {
    baseURL: 'http://127.0.0.1:4173/',
    locale: 'nb-NO',
    timezoneId: 'Europe/Oslo',
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
    launchOptions: chrome ? { executablePath: chrome, args: ['--no-sandbox'] } : {},
  },
  projects: [
    { name: 'pc', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } },
    { name: 'mobil', use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 900 }, hasTouch: true } },
  ],
});
