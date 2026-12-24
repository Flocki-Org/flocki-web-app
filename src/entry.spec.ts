import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const { landing, pending, loadBootstrap, leaveUnknown, app, website, roster } = vi.hoisted(() => ({
  landing: vi.fn(), pending: vi.fn(), loadBootstrap: vi.fn(), leaveUnknown: vi.fn(),
  app: vi.fn(), website: vi.fn(), roster: vi.fn(),
}))
vi.mock('./apexLanding', () => ({ mountApexLanding: landing }))
vi.mock('./pendingSetup', () => ({ mountPendingSetup: pending }))
vi.mock('./tenantBootstrap', () => ({ loadTenantBootstrap: loadBootstrap, leaveUnknownTenant: leaveUnknown }))
vi.mock('./main', () => { app(); return {} })
vi.mock('./website/public', () => { website(); return {} })
vi.mock('./views/Ministries/publicReply', () => { roster(); return {} })

beforeEach(() => {
  vi.resetModules()
  vi.resetAllMocks()
  document.body.innerHTML = '<div id="app"></div>'
})
afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

async function startAt(url: string) {
  const location = new URL(url)
  const replace = vi.fn()
  vi.stubGlobal('location', Object.assign(location, { replace }))
  await import('./entry')
  await flushPromises()
  return replace
}

it('redirects only the legacy Slack callback before loading tenant or authenticated app code', async () => {
  const replace = await startAt('https://flocki-admin.onrender.com/settings/integrations/slack?code=synthetic&state=test')
  expect(replace).toHaveBeenCalledWith('https://citychurch.flocki.cloud/settings/integrations/slack?code=synthetic&state=test')
  expect(loadBootstrap).not.toHaveBeenCalled()
  expect(app).not.toHaveBeenCalled()
  expect(landing).not.toHaveBeenCalled()
})

it('normal legacy navigation shows the landing without loading tenant or authenticated app code', async () => {
  const replace = await startAt('https://flocki-admin.onrender.com/login')
  expect(replace).not.toHaveBeenCalled()
  expect(landing).toHaveBeenCalledOnce()
  expect(loadBootstrap).not.toHaveBeenCalled()
  expect(app).not.toHaveBeenCalled()
})

it('loads pending tenant setup instead of the authenticated app', async () => {
  const tenant = { slug: 'citychurch', status: 'pending_setup', name: 'CityChurch' }
  loadBootstrap.mockResolvedValue(tenant)
  await startAt('https://citychurch.flocki.cloud/login')
  expect(loadBootstrap).toHaveBeenCalledOnce()
  expect(pending).toHaveBeenCalledWith(tenant)
  expect(app).not.toHaveBeenCalled()
})

it('loads the public website after active tenant bootstrap, never the authenticated app', async () => {
  loadBootstrap.mockResolvedValue({ slug: 'citychurch', status: 'active', name: 'CityChurch' })
  await startAt('https://citychurch.flocki.cloud/web')
  expect(loadBootstrap).toHaveBeenCalledOnce()
  expect(website).toHaveBeenCalledOnce()
  expect(app).not.toHaveBeenCalled()
})

it('loads the public roster response after active tenant bootstrap', async () => {
  loadBootstrap.mockResolvedValue({ slug: 'citychurch', status: 'active', name: 'CityChurch' })
  await startAt('https://citychurch.flocki.cloud/roster-reply#accept.synthetic')
  expect(roster).toHaveBeenCalledOnce()
  expect(app).not.toHaveBeenCalled()
})
