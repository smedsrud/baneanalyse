import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  // Relative stier, så appen virker under https://<bruker>.github.io/<repo>/ og fra hvor som helst ellers
  base: './',
  build: { chunkSizeWarningLimit: 1200 },
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        name: 'Track Performance · Baneanalyse',
        short_name: 'Track Perf',
        description: 'Rundetider fra VinkSite koblet med data fra sykkelcomputeren, spilt av på banen.',
        lang: 'no',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#0b0b0b',
        theme_color: '#0b0b0b',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Alt appen trenger caches, så den virker uten nett på banen
        globPatterns: ['**/*.{js,css,html,png,jpg,svg,webmanifest}', 'demo/*.{csv,fit}', '*.zwo'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
})
