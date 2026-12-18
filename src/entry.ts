// Public sites must never bootstrap browser renewal, admin routing or polling.
if (/^\/web(?:\/|$)/.test(window.location.pathname)) {
  void import('./website/public')
} else if (window.location.pathname === '/roster-reply') {
  void import('./views/Ministries/publicReply')
} else {
  void import('./main')
}
