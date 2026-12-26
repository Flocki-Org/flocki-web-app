import { afterEach, expect, it, vi } from 'vitest'
import {
  churchOrigin,
  churchSlugFromHost,
  legacyDemoLink,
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


it('preserves a legacy Slack callback and known signed links on the original demo host only', () => {
  const old = 'https://flocki-admin.onrender.com'
  const church = 'https://citychurch.flocki.cloud'
  for (const path of [
    '/settings/integrations/slack?code=synthetic&state=demo',
    '/settings/integrations/trello?code=synthetic&state=demo',
    '/api/integrations/trello/callback?code=synthetic&state=demo',
    '/accept-invite#token=synthetic&mode=reset',
    '/roster-reply#accept.synthetic',
    '/unsubscribe#synthetic',
    '/notifications/activity/synthetic',
  ]) {
    expect(legacyDemoLink(new URL(old + path))).toBe(church + path)
    expect(legacyDemoLink(new URL(church + path))).toBeNull()
    expect(legacyDemoLink(new URL('https://other.example' + path))).toBeNull()
  }
})

it('keeps ordinary legacy navigation, malformed callbacks and injected hosts on the landing page', () => {
  const old = 'https://flocki-admin.onrender.com'
  for (const path of [
    '/', '/login', '/web', '/settings/integrations/slack',
    '/settings/integrations/slack?code=synthetic',
    '/settings/integrations/slack?state=demo',
    '/settings/integrations/slack?code=a&code=b&state=c',
    '/settings/integrations/slack?code=a&state=b&state=c',
    '/settings/integrations/trello',
    '/settings/integrations/trello?code=synthetic',
    '/settings/integrations/trello?state=demo',
    '/api/integrations/trello/callback?code=a&code=b&state=c',
    '//evil.example/accept-invite#token=synthetic',
  ]) {
    expect(legacyDemoLink(new URL(old + path))).toBeNull()
  }
})

it('recognises only valid single-label church hosts and rejects reserved names', () => {
  expect(churchSlugFromHost('My-Church.flocki.cloud')).toBe('my-church')
  for (const slug of ['www', 'admin', 'slack', 'api', 'auth', 'mail', 'assets', 'app',
    'static', 'cdn', 'status', 'health', 'healthz', '-start', 'end-', 'a.b']) {
    const host = slug + '.flocki.cloud'
    expect(churchSlugFromHost(host)).toBeNull()
    expect(shouldShowApexLanding(host)).toBe(true)
  }
  expect(churchSlugFromHost('citychurch.flocki.cloud.evil.example')).toBeNull()
})
