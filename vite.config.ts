/// <reference types="vitest" />
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'

// One HTML file per public address so each loads directly on GitHub Pages (spec 001 FR-1, AC-1.3).
export default defineConfig({
  plugins: [react(), tsconfigPaths()],
  css: {
    postcss: {},
  },
  base: '/',
  appType: 'mpa',
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        hms: resolve(__dirname, 'hms/index.html'),
        pms: resolve(__dirname, 'pms/index.html'),
        notFound: resolve(__dirname, '404.html'),
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
