import { legacyDemoLink, shouldShowApexLanding } from '@/tenantHost'
import { leaveUnknownTenant, loadTenantBootstrap } from '@/tenantBootstrap'

async function start() {
  const legacyLink = legacyDemoLink(window.location)
  if (legacyLink) {
    window.location.replace(legacyLink)
    return
  }
  if (shouldShowApexLanding()) {
    const { mountApexLanding } = await import('./apexLanding')
    mountApexLanding()
    return
  }

  const root = document.getElementById('app')!
  root.textContent = 'Loading Flocki…'

  try {
    const tenant = await loadTenantBootstrap()
    if (tenant.status === 'pending_setup') {
      const { mountPendingSetup } = await import('./pendingSetup')
      mountPendingSetup(tenant)
      return
    }
    if (tenant.status !== 'active') {
      if (!leaveUnknownTenant()) {
        const { mountApexLanding } = await import('./apexLanding')
        mountApexLanding()
      }
      return
    }
  } catch (error) {
    const status = (error as { status?: number }).status
    if (status === 400 || status === 404) {
      if (!leaveUnknownTenant()) {
        const { mountApexLanding } = await import('./apexLanding')
        mountApexLanding()
      }
      return
    }
    root.textContent = 'Couldn’t load this church. Check your connection and try again.'
    return
  }

  if (/^\/web(?:\/|$)/.test(window.location.pathname)) {
    void import('./website/public')
  } else if (window.location.pathname === '/roster-reply') {
    void import('./views/Ministries/publicReply')
  } else {
    void import('./main')
  }
}

void start()
