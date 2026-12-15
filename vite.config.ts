import { fileURLToPath, URL } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    proxy: {
      '^/browser-auth/(status|login|refresh|logout)$': {
        target: process.env.VITE_API_BASE_URL || 'http://localhost:8001',
        changeOrigin: true,
      },
    },
  },
  oxc: {
    target: 'es2022',
  },
  build: {
    target: 'es2022',
  },
  test: {
    environment: 'jsdom',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,js,vue}'],
      exclude: ['src/**/*.d.ts', 'src/**/*.{test,spec}.{ts,js}'],
      reportsDirectory: './coverage',
      reporter: ['text-summary', 'html', 'lcovonly', 'cobertura', 'json-summary'],
    },
  },
})
