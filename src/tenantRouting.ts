const LEGACY_WEB_HOST = 'flocki-admin.onrender.com'
const DEMO_WEB_ORIGIN = 'https://citychurch.flocki.cloud'
const TENANT_HOST = /^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\.flocki\.cloud$/
const RESERVED_HOSTS = new Set(['admin', 'slack'])

type WebLocation = Pick<Location, 'hostname' | 'origin' | 'pathname' | 'search' | 'hash'>

export function tenantApiBaseUrl(location: Pick<WebLocation, 'hostname' | 'origin'>): string | null {
  const tenant = location.hostname.match(TENANT_HOST)?.[1]
  return tenant && !RESERVED_HOSTS.has(tenant) ? location.origin + '/api' : null
}

// Only the existing single-church Render demo is redirected. Assign URL
// properties separately so a path beginning with // cannot change the host.
export function legacyWebRedirect(location: WebLocation): string | null {
  if (location.hostname !== LEGACY_WEB_HOST) return null
  const target = new URL(DEMO_WEB_ORIGIN)
  target.pathname = location.pathname
  target.search = location.search
  target.hash = location.hash
  return target.href
}
