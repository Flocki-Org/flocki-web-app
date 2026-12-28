import { apiUrl } from '@/apiOrigin'
import { churchSlugFromHost, isLocalHost, redirectToApexLanding } from '@/tenantHost'

export type TenantStatus = 'pending_setup' | 'active' | 'suspended' | 'archived'

export type TenantBootstrap = {
  slug: string
  status: TenantStatus
  name: string
  is_demo?: boolean
  default_locale?: string
}

let current: TenantBootstrap | null = null

const statuses = new Set<TenantStatus>(['pending_setup', 'active', 'suspended', 'archived'])

function readBootstrap(payload: unknown): TenantBootstrap | null {
  if (!payload || typeof payload !== 'object') return null
  const data = payload as Record<string, unknown>
  const slug = typeof data.slug === 'string' ? data.slug.trim().toLowerCase() : ''
  const status = typeof data.status === 'string' ? data.status : ''
  const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim() : slug
  if (!slug || !statuses.has(status as TenantStatus)) return null
  return { ...(typeof data.default_locale === 'string' ? { default_locale: data.default_locale } : {}), slug, status: status as TenantStatus, name, ...(typeof data.is_demo === 'boolean' ? { is_demo: data.is_demo } : {}) }
}

export function currentTenant() {
  return current
}

export function setCurrentTenant(tenant: TenantBootstrap | null) {
  current = tenant
}

export async function loadTenantBootstrap(signal?: AbortSignal): Promise<TenantBootstrap> {
  const response = await fetch(apiUrl('/tenant/bootstrap'), {
    credentials: 'omit',
    cache: 'no-store',
    signal,
  })
  if (response.status === 400 || response.status === 404) {
    const error = new Error('unknown-tenant')
    ;(error as Error & { status: number }).status = response.status
    throw error
  }
  if (!response.ok) {
    throw new Error('bootstrap-unavailable')
  }
  const tenant = readBootstrap(await response.json())
  if (!tenant) throw new Error('bootstrap-unavailable')
  // For production hosts, require the trusted gateway's returned slug to
  // match the actual church hostname before accepting any tenant state.
  if (!isLocalHost() && churchSlugFromHost() !== tenant.slug) {
    throw new Error('bootstrap-unavailable')
  }
  current = tenant
  return tenant
}

export function leaveUnknownTenant() {
  current = null
  return redirectToApexLanding()
}
