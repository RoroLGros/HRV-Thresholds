import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  // On GitHub Pages the app is served from /<repo>/ (set by the deploy workflow).
  base: process.env.BASE_PATH ?? '/',
  plugins: [
    react(),
    // Makes the app installable on phones and usable offline.
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Seuils VFC',
        short_name: 'Seuils VFC',
        description: "Estimation des seuils d'entraînement (HRVT1/HRVT2) avec une ceinture Polar H10",
        lang: 'fr',
        theme_color: '#d6336c',
        background_color: '#fafafa',
        display: 'standalone',
        icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml' }],
      },
    }),
  ],
  test: {
    include: ['tests/**/*.test.ts'],
  },
})
