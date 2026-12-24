import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const { landing, pending, loadBootstrap, leaveUnknown, app, website, roster, platform } = vi.hoisted(() => ({
  landing: vi.fn(), pending: vi.fn(), loadBootstrap: vi.fn(), leaveUnknown: vi.fn(),
  app: vi.fn(), website: vi.fn(), roster: vi.fn(), platform: vi.fn(),
}))
vi.mock('./platformProvisioning', () => ({ mountPlatformProvisioning: platform }))
vi.mock('./apexLanding', () => ({ mountApexLanding: landing }))
vi.mock('./pendingSetup', () => ({ mountPendingSetup: pending }))
vi.mock('./tenantBootstrap', () => ({ loadTenantBootstrap: loadBootstrap, leaveUnknownTenant: leaveUnknown }))
vi.mock('./main', () => { app(); return {} })
vi.mock('./website/public', () => ({ mountPublicWebsite: website }))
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

it.each(['/web', '/web/', '/web/sermons'])('loads the public website at %s without tenant bootstrap or the authenticated app', async (path) => {
  await startAt('https://citychurch.flocki.cloud' + path)
  expect(loadBootstrap).not.toHaveBeenCalled()
  expect(website).toHaveBeenCalledOnce()
  expect(app).not.toHaveBeenCalled()
})

it('keeps admin and lookalike routes behind tenant bootstrap', async () => {
  loadBootstrap.mockResolvedValue({ slug: 'citychurch', status: 'pending_setup' })
  await startAt('https://citychurch.flocki.cloud/website')
  expect(loadBootstrap).toHaveBeenCalledOnce()
  expect(website).not.toHaveBeenCalled()
  expect(pending).toHaveBeenCalledOnce()
})

it('loads the public roster response after active tenant bootstrap', async () => {
  loadBootstrap.mockResolvedValue({ slug: 'citychurch', status: 'active', name: 'CityChurch' })
  await startAt('https://citychurch.flocki.cloud/roster-reply#accept.synthetic')
  expect(roster).toHaveBeenCalledOnce()
  expect(app).not.toHaveBeenCalled()
})

it('renders an accessible skeleton while waiting for tenant bootstrap', async () => {
  let resolve!: (value: unknown) => void
  loadBootstrap.mockReturnValue(new Promise(r => { resolve = r }))
  const replace = await startAt('https://citychurch.flocki.cloud/')
  const loader = document.querySelector('.startup-loading')
  expect(loader?.classList.contains('startup-loading--workspace')).toBe(true)
  expect(loader?.getAttribute('role')).toBe('status')
  expect(loader?.querySelector('.startup-workspace')?.getAttribute('aria-hidden')).toBe('true')
  expect(app).not.toHaveBeenCalled()
  resolve({ status: 'active', slug: 'citychurch', name: 'CityChurch' })
  await flushPromises()
  expect(app).toHaveBeenCalledOnce()
  expect(replace).not.toHaveBeenCalled()
})

it('offers a retry after a network problem and resumes bootstrap', async () => {
  loadBootstrap.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({
    status: 'pending_setup', slug: 'citychurch', name: 'CityChurch',
  })
  await startAt('https://citychurch.flocki.cloud/login')
  expect(document.querySelector('[role="alert"]')?.textContent).toContain('Couldn’t load')
  expect(document.querySelector('.startup-spinner')).toBeNull()
  const retry = document.querySelector<HTMLButtonElement>('.startup-error button')!
  expect(retry.textContent).toBe('Try again')
  retry.click()
  await flushPromises()
  expect(loadBootstrap).toHaveBeenCalledTimes(2)
  await vi.waitFor(() => expect(pending).toHaveBeenCalledOnce())
})

it('opens platform provisioning only on the apex without a tenant bootstrap', async () => {
  await startAt('https://flocki.cloud/platform/tenants')
  expect(platform).toHaveBeenCalledOnce()
  expect(loadBootstrap).not.toHaveBeenCalled()
  expect(landing).not.toHaveBeenCalled()
  expect(app).not.toHaveBeenCalled()
})

it('does not expose the platform UI on a church host', async () => {
  loadBootstrap.mockResolvedValue({ slug: 'citychurch', status: 'active', name: 'CityChurch' })
  await startAt('https://citychurch.flocki.cloud/platform/tenants')
  expect(platform).not.toHaveBeenCalled()
  expect(loadBootstrap).toHaveBeenCalledOnce()
})
