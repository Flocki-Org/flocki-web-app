import { afterEach, expect, it, vi } from 'vitest'
import {
  churchOrigin,
  isApexHost,
  isLegacyBrowserHost,
  shouldShowApexLanding,
  tenantBrowserOrigin,
} from './tenantHost'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('treats the apex, www, and old Render browser hosts as the landing page', () => {
  expect(isApexHost('flocki.cloud')).toBe(true)
  expect(isApexHost('www.flocki.cloud')).toBe(true)
  expect(isLegacyBrowserHost('flocki-admin.onrender.com')).toBe(true)
  expect(shouldShowApexLanding('citychurch.flocki.cloud')).toBe(false)
  expect(shouldShowApexLanding('localhost')).toBe(false)
})

it('builds church links on the tenant flocki.cloud host', () => {
  expect(churchOrigin('citychurch')).toBe('https://citychurch.flocki.cloud')
  vi.stubGlobal('location', { hostname: 'citychurch.flocki.cloud', origin: 'https://citychurch.flocki.cloud' })
  expect(tenantBrowserOrigin('citychurch')).toBe('https://citychurch.flocki.cloud')
})

it('keeps local invite links on the local web origin', () => {
  vi.stubGlobal('location', { hostname: 'localhost', origin: 'http://localhost:3000' })
  expect(tenantBrowserOrigin('citychurch')).toBe('http://localhost:3000')
})
