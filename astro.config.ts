import { AstroPWAIntegration } from '@vite-pwa/astro';
import { defineConfig } from 'astro/config';

export default defineConfig({
  output: 'static',
  site: 'https://malath.raaqim.org',
  integrations: [
    AstroPWAIntegration({
      registerType: 'autoUpdate',
      injectRegister: false,
      manifest: false,
      generateSW: {
        globPatterns: [
          'index.html',
          'site.webmanifest',
          '*.{ico,png}',
          '_astro/*.{js,css}',
          '_astro/*-{arabic,latin}-wght-*.woff2',
        ],
        globIgnores: ['og-image.png'],
        navigateFallback: null,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
});
