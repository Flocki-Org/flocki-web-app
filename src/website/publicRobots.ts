// A real published site is indexable only when its public API confirms
// the tenant isn't a demo. The absent flag during rollout fails closed.
export function applyPublicRobotsPolicy(isDemo: unknown) {
  const marker = document.head.querySelector('meta[data-flocki-public-robots]')
  if (isDemo === false) {
    marker?.remove()
    return
  }
  if (marker) return
  const robots = document.createElement('meta')
  robots.name = 'robots'
  robots.content = 'noindex,nofollow'
  robots.setAttribute('data-flocki-public-robots', '')
  document.head.append(robots)
}
