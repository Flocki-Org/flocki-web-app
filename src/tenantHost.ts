const APEX_HOSTS = new Set(['flocki.cloud', 'www.flocki.cloud'])
const LEGACY_BROWSER_HOSTS = new Set([
  'flocki-admin.onrender.com',
  'flocki-web-app.onrender.com',
  'flocki-api.onrender.com',
])

export const APEX_ORIGIN = 'https://flocki.cloud'

export function isLocalHost(hostname = window.location.hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.localhost')
}

export function isApexHost(hostname = window.location.hostname) {
  return APEX_HOSTS.has(hostname.toLowerCase())
}

export function isLegacyBrowserHost(hostname = window.location.hostname) {
  return LEGACY_BROWSER_HOSTS.has(hostname.toLowerCase())
}

export function shouldShowApexLanding(hostname = window.location.hostname) {
  return isApexHost(hostname) || isLegacyBrowserHost(hostname)
}

export function churchOrigin(slug: string) {
  return `https://${slug}.flocki.cloud`
}

export function tenantBrowserOrigin(slug?: string | null) {
  if (isLocalHost()) return window.location.origin
  if (slug) return churchOrigin(slug)
  return window.location.origin
}

export function redirectToApexLanding() {
  if (isLocalHost()) return false
  window.location.replace(`${APEX_ORIGIN}/`)
  return true
}
