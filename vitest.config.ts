import { defineConfig } from 'vitest/config';

// Egne innstillinger for testene (uten PWA og Svelte-plugin): rene TypeScript-moduler i Node
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // Datoer og klokkeslett regnes i norsk tid, som i appen
    env: { TZ: 'Europe/Oslo' },
    testTimeout: 60000,
  },
});
