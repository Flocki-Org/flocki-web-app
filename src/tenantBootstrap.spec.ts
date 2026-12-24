import { afterEach, expect, it, vi } from 'vitest'
import { currentTenant, loadTenantBootstrap, setCurrentTenant } from './tenantBootstrap'

afterEach(() => {
  setCurrentTenant(null)
  vi.unstubAllGlobals()
})

it('reads public tenant status from the same-origin bootstrap route', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
    slug: 'MidrandChapel',
    status: 'pending_setup',
    name: 'midrandchapel',
  }), { status: 200, headers: { 'content-type': 'application/json' } })))

  await expect(loadTenantBootstrap()).resolves.toEqual({
    slug: 'midrandchapel',
    status: 'pending_setup',
    name: 'midrandchapel',
  })
  expect(fetch).toHaveBeenCalledWith('/api/tenant/bootstrap', expect.objectContaining({
    credentials: 'omit',
    cache: 'no-store',
  }))
})

it('treats a missing tenant as unknown', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"detail":"Not found"}', { status: 404 })))
  await expect(loadTenantBootstrap()).rejects.toMatchObject({ message: 'unknown-tenant', status: 404 })
})


it('rejects a gateway bootstrap for a different church hostname', async () => {
  vi.stubGlobal('location', new URL('https://citychurch.flocki.cloud/login'))
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
    slug: 'otherchurch',
    status: 'active',
    name: 'Other church',
  }))))
  await expect(loadTenantBootstrap()).rejects.toThrow('bootstrap-unavailable')
  expect(currentTenant()).toBeNull()
})

it('accepts a bootstrap matching the current church hostname', async () => {
  vi.stubGlobal('location', new URL('https://citychurch.flocki.cloud/login'))
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
    slug: 'citychurch',
    status: 'active',
    name: 'City Church',
  }))))
  await expect(loadTenantBootstrap()).resolves.toEqual({
    slug: 'citychurch',
    status: 'active',
    name: 'City Church',
  })
})


it('propagates the trusted bootstrap demo flag', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
    slug: 'midrandchapel', status: 'active', name: 'Midrand Chapel', is_demo: true,
  }))))
  await expect(loadTenantBootstrap()).resolves.toMatchObject({is_demo:true})
  expect(currentTenant()?.is_demo).toBe(true)
})
