import { legacyDemoLink, shouldShowApexLanding } from '@/tenantHost'
import { leaveUnknownTenant, loadTenantBootstrap } from '@/tenantBootstrap'
import { showStartupLoading, showStartupError } from './startupLoading'

async function start() {
  const legacyLink = legacyDemoLink(window.location)
  if (legacyLink) {
    window.location.replace(legacyLink)
    return
  }
  if ((window.location.hostname === 'flocki.cloud' || import.meta.env.DEV && ['localhost', '127.0.0.1'].includes(window.location.hostname)) && /^\/platform\/tenants\/?$/.test(window.location.pathname)) {
    const { mountPlatformProvisioning } = await import('./platformProvisioning')
    mountPlatformProvisioning()
    return
  }
  if (shouldShowApexLanding()) {
    const { mountApexLanding } = await import('./apexLanding')
    mountApexLanding()
    return
  }

  const root = document.getElementById('app')!
  showStartupLoading(root)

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
    showStartupError(root, 'Couldn’t load this church. Check your connection and try again.', () => { void start() })
    return
  }

  try {
    if (/^\/web(?:\/|$)/.test(window.location.pathname)) {
      await import('./website/public')
    } else if (window.location.pathname === '/roster-reply') {
      await import('./views/Ministries/publicReply')
    } else {
      await import('./main')
    }
  } catch {
    showStartupError(root, 'Couldn’t open Flocki. Please try again.', () => window.location.reload())
  }
}

void start()
