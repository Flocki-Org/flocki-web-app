const APEX_HOSTS = new Set(['flocki.cloud', 'www.flocki.cloud'])
const LEGACY_BROWSER_HOSTS = new Set([
  'flocki-admin.onrender.com',
  'flocki-web-app.onrender.com',
  'flocki-api.onrender.com',
])

const LEGACY_DEMO_HOST = 'flocki-admin.onrender.com'
const LEGACY_DEMO_ORIGIN = 'https://citychurch.flocki.cloud'
const TENANT_HOST_RE = /^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\.flocki\.cloud$/
const RESERVED_SLUGS = new Set([
  'www', 'admin', 'slack', 'api', 'auth', 'mail', 'assets', 'app', 'static',
  'cdn', 'status', 'health', 'healthz',
])

export function churchSlugFromHost(hostname = window.location.hostname) {
  const slug = TENANT_HOST_RE.exec(hostname.toLowerCase())?.[1]
  return slug && !RESERVED_SLUGS.has(slug) ? slug : null
}

// The pre-tenant Render deployment had exactly one church. Ordinary visits
// still show the landing page; only recognised old links can move to it.
// A link cannot pick its own destination or send credentials to another host.
export function legacyDemoLink(location: Pick<Location, 'hostname' | 'pathname' | 'search' | 'hash'>) {
  if (location.hostname.toLowerCase() !== LEGACY_DEMO_HOST) return null
  const query = new URLSearchParams(location.search)
  const oauthCallback = (path: string) => location.pathname === path &&
    query.getAll('code').length === 1 && !!query.get('code') &&
    query.getAll('state').length === 1 && !!query.get('state')
  const slackCallback = oauthCallback('/settings/integrations/slack')
  const trelloCallback = oauthCallback('/settings/integrations/trello') ||
    oauthCallback('/api/integrations/trello/callback')
  const oldSignedLink = (
    ['/accept-invite', '/unsubscribe', '/roster-reply'].includes(location.pathname) && !!location.hash
  ) || /^\/notifications\/activity\/[^/]+$/.test(location.pathname)
  if (!slackCallback && !trelloCallback && !oldSignedLink) return null
  const target = new URL(LEGACY_DEMO_ORIGIN)
  target.pathname = location.pathname
  target.search = location.search
  target.hash = location.hash
  return target.href
}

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
  return isApexHost(hostname) || isLegacyBrowserHost(hostname) ||
    (!isLocalHost(hostname) && !churchSlugFromHost(hostname))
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
