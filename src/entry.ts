import { tr } from '@/i18n'
import { setLanguage, loginLanguage, setChurchLanguage } from './i18n'
import { initMonitoring } from './monitoring'
import { legacyDemoLink, shouldShowApexLanding } from '@/tenantHost'
import { leaveUnknownTenant, loadTenantBootstrap } from '@/tenantBootstrap'
import { showStartupLoading, showStartupError } from './startupLoading'

initMonitoring()

async function start() {
  await setLanguage(navigator.language)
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

  // The published website API validates the host tenant itself. Avoid an
  // extra registry/bootstrap round trip before loading the public site.
  if (/^\/web(?:\/|$)/.test(window.location.pathname)) {
    try {
      const { mountPublicWebsite } = await import('./website/public')
      mountPublicWebsite()
    } catch {
      showStartupError(root, tr('Website unavailable. Please try again later.'), () => window.location.reload())
    }
    return
  }

  try {
    const tenant = await loadTenantBootstrap()
    setChurchLanguage(tenant.default_locale)
    if (tenant.status === 'active') await setLanguage(window.location.pathname === '/roster-reply' ? tenant.default_locale : loginLanguage())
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
    showStartupError(root, tr('Couldn’t load this church. Check your connection and try again.'), () => { void start() })
    return
  }

  try {
    if (window.location.pathname === '/roster-reply') {
      await import('./views/Ministries/publicReply')
    } else {
      await import('./main')
    }
  } catch {
    showStartupError(root, tr('Couldn’t open Flocki. Please try again.'), () => window.location.reload())
  }
}

void start()
