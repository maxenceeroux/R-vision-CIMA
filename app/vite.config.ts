/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))

// GitHub Pages: https://<user>.github.io/R-vision-CIMA/
export default defineConfig(({ command }) => {
  const base = command === 'build' ? '/R-vision-CIMA/' : '/'
  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'favicon.ico', 'apple-touch-icon.png', 'robots.txt'],
        manifest: {
          name: 'Révision CIMA P2',
          short_name: 'Révi CIMA',
          description: 'Révision CIMA P2 : cartes, fiches et examens blancs',
          lang: 'fr',
          start_url: base,
          scope: base,
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#0b0b12',
          theme_color: '#4f46e5',
          icons: [
            { src: 'pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
          globIgnores: ['**/splash-*.png', '**/og-image.png'],
          navigateFallback: 'index.html',
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        },
      }),
    ],
    build: { chunkSizeWarningLimit: 1200 },
    server: { fs: { allow: [path.resolve(here, '..')] } },
    test: { environment: 'node', include: ['src/**/*.test.ts'] },
  }
})
