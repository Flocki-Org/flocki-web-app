import { afterEach, expect, it, vi } from 'vitest'
import { apiPath, apiUrl, resolveApiBaseUrl } from './apiOrigin'

afterEach(() => {
  vi.unstubAllEnvs()
  delete window._env_
})

it('keeps browser API calls on the same-origin /api path', () => {
  window._env_ = { APP_API_PROTOCOL: 'http', APP_API_URL: 'localhost', APP_API_PORT: '8001' }
  vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:8001')
  vi.stubEnv('DEV', true)
  expect(resolveApiBaseUrl()).toBe('/api')
  expect(apiUrl('/browser-auth/status')).toBe('/api/browser-auth/status')
  expect(apiUrl('website-api/website')).toBe('/api/website-api/website')
})

it('strips the /api prefix when reading request paths', () => {
  expect(apiPath('/api/auth/me')).toBe('/auth/me')
  expect(apiPath('http://localhost:3000/api/browser-auth/login')).toBe('/browser-auth/login')
  expect(apiPath('/auth/me')).toBe('/auth/me')
})
