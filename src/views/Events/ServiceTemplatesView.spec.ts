import { mount, flushPromises } from '@vue/test-utils'
import { it, expect, vi } from 'vitest'
import ServiceTemplatesView from './ServiceTemplatesView.vue'

const get = vi.hoisted(() => vi.fn())
vi.mock('@/api/events', () => ({
  namedTemplatesApi: {
    list: async () => [{ id: 1, name: 'Morning', itemCount: 1 }, { id: 2, name: 'Evening', itemCount: 0 }],
    get,
  },
}))
vi.mock('@/accessSession', () => ({ hasPermission: () => false, canOpenRoute: () => false }))

it('filters locally and previews on demand without exposing mutation controls to viewers', async () => {
  const view = mount(ServiceTemplatesView, { global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } } })
  await flushPromises()
  expect(view.text()).not.toContain('Create template')
  expect(view.find('[aria-label^="Delete"]').exists()).toBe(false)
  await view.get('input').setValue('MORN')
  expect(view.text()).not.toContain('Evening')
  expect(get).not.toHaveBeenCalled()
  get.mockResolvedValue({ items: [{ title: 'Welcome', durationMinutes: 3 }] })
  await view.get('.directory-toggle').trigger('click')
  await flushPromises()
  expect(get).toHaveBeenCalledWith(1)
  expect(view.text()).toContain('Welcome')
  expect(view.text()).toContain('3 min')
  view.unmount()
})
