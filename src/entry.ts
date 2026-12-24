import { legacyWebRedirect } from './tenantRouting'

// Redirect the legacy host before loading any app or session code.
const redirect = legacyWebRedirect(window.location)
if (redirect) {
  window.location.replace(redirect)
} else if (/^\/web(?:\/|$)/.test(window.location.pathname)) {
  void import('./website/public')
} else if (window.location.pathname === '/roster-reply') {
  void import('./views/Ministries/publicReply')
} else {
  void import('./main')
}
