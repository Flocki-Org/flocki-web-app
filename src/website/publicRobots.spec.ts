import { afterEach, expect, it } from 'vitest'
import { applyPublicRobotsPolicy } from './publicRobots'

afterEach(() => { document.head.querySelectorAll('meta[data-flocki-public-robots]').forEach(node => node.remove()) })

it('prevents demo, unavailable and unknown-mode sites from being indexed without a bootstrap request', () => {
  applyPublicRobotsPolicy(true)
  expect(document.querySelector('meta[data-flocki-public-robots]')?.getAttribute('content')).toBe('noindex,nofollow')
  applyPublicRobotsPolicy(undefined)
  expect(document.querySelectorAll('meta[data-flocki-public-robots]')).toHaveLength(1)
  applyPublicRobotsPolicy(false)
  expect(document.querySelector('meta[data-flocki-public-robots]')).toBeNull()
})
