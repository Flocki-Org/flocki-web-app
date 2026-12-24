import { afterEach, expect, it, vi } from 'vitest'
import { loadTenantBootstrap, setCurrentTenant } from './tenantBootstrap'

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
