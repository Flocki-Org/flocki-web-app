// Public sites must never bootstrap browser renewal, admin routing or polling.
if (/^\/web(?:\/|$)/.test(window.location.pathname)) {
  void import('./website/public')
} else {
  void import('./main')
}
