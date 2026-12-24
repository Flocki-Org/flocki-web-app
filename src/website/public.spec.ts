import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mountPublicWebsite } from './public'

vi.mock('./ChurchSite.vue', () => ({ default: { template: '<main>Published church</main>' } }))
const fetchPublic = vi.fn()

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>'
  vi.stubGlobal('location', new URL('https://citychurch.flocki.cloud/web'))
  vi.stubGlobal('fetch', fetchPublic)
  fetchPublic.mockReset()
})
afterEach(() => {
  vi.unstubAllGlobals()
  document.head.querySelectorAll('meta[data-flocki-public-robots], meta[name="description"]').forEach(node => node.remove())
  document.body.innerHTML = ''
})

it.each([true, false])('renders published data with one unauthenticated request (demo=%s)', async (isDemo) => {
  fetchPublic.mockResolvedValue({
    ok: true, json: async () => ({
      is_demo: isDemo, site: { name: 'Example Church', description: 'Example', layout: 'pages',
        pages: [{ slug: 'home', enabled: true, label: 'Home', heading: 'Welcome', body: '' }] },
      events: [], sermons: [], services: [],
    }),
  })
  mountPublicWebsite()
  await flushPromises()
  expect(fetchPublic).toHaveBeenCalledExactlyOnceWith('/api/website-api/website', { credentials: 'omit' })
  expect(document.querySelector('main')?.textContent).toBe('Published church')
  expect(Boolean(document.querySelector('meta[data-flocki-public-robots]'))).toBe(isDemo)
})

it('shows unpublished rather than opening admin setup for a rejected tenant or publication', async () => {
  fetchPublic.mockResolvedValue({ ok: false, status: 404 })
  mountPublicWebsite()
  await flushPromises()
  expect(fetchPublic).toHaveBeenCalledTimes(1)
  expect(document.querySelector('#app')?.textContent).toBe('This website is not published.')
  expect(document.querySelector('meta[data-flocki-public-robots]')?.getAttribute('content')).toBe('noindex,nofollow')
})
