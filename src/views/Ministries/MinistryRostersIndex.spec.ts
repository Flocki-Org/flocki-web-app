import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import MinistryRostersIndex from './MinistryRostersIndex.vue'
const list = vi.hoisted(() => vi.fn())
vi.mock('@/api/rosters', () => ({ rostersApi: { list } }))
it('distinguishes a load failure from an empty roster and routes the retried result to its ministry', async () => {
  list.mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce([{ id: 17, name: 'Hospitality' }])
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/', component: MinistryRostersIndex },
    { path: '/ministries/:id/roster', name: 'ministry-schedule', component: { template: '<div />' } },
  ] })
  await router.push('/')
  const view = mount(MinistryRostersIndex, { global: { plugins: [router] } })
  await flushPromises()
  expect(view.get('[role=alert]').text()).toContain('Could not load your rosters.')
  expect(view.text()).not.toContain('No ministry rosters available.')
  await view.get('[role=alert] button').trigger('click')
  await flushPromises()
  expect(view.find('[role=alert]').exists()).toBe(false)
  expect(view.get('a').text()).toContain('Hospitality')
  expect(view.get('a').attributes('href')).toBe('/ministries/17/roster')
})
