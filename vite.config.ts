import { fileURLToPath, URL } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

const apiTarget = process.env.FLOCKI_API_PROXY_TARGET || 'http://localhost:8001'
const devTenant = process.env.FLOCKI_DEV_TENANT || 'citychurch'

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    proxy: {
      '^/api(?:/|$)': {
        target: apiTarget,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, '') || '/',
        configure(proxy) {
          proxy.on('proxyReq', (proxyReq) => {
            proxyReq.removeHeader('x-flocki-tenant')
            proxyReq.removeHeader('x-flocki-gateway-secret')
            proxyReq.removeHeader('x-gateway-secret')
            proxyReq.setHeader('X-Flocki-Tenant', devTenant)
          })
        },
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
