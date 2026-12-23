import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import DashboardView from './DashboardView.vue'
vi.mock('@/accessSession', () => ({ accessIdentity: {value:null}, hasPermission: () => false, hasAnyScope: () => false }))
vi.mock('@/api/events', () => ({ eventsApi: {} }))
it('does not fetch restricted data and preserves the chosen layout when reset fails', async () => {
  const widgets = [{ id: 'this_week', visible: false }, { id: 'services_to_plan', visible: true }]
  const layout = { customised: true, widgets, catalogue: [{ id: 'this_week', label: 'This week' }, { id: 'services_to_plan', label: 'Plans to finish' }] }
  const get = vi.fn().mockResolvedValue({ data: layout })
  const reset = vi.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce({ data: { widgets: [{ id: 'this_week', visible: true }] } })
  const view = mount(DashboardView, { global: { provide: { axios: { get, delete: reset } },
    stubs: { PersonAvatar: true, UserProfilePopup: true, RouterLink: true } } })
  const button = (label: string) => view.findAll('button').find(item => item.text() === label)!
  await flushPromises()
  expect(get.mock.calls).toEqual([['/dashboard/layout']])
  expect(view.findAll('h2').map(h => h.text())).toEqual(['Plans to finish'])
  await button('Arrange').trigger('click')
  await button('Show').trigger('click')
  await button('Cancel').trigger('click')
  expect(view.findAll('h2').map(h => h.text())).toEqual(['Plans to finish'])
  await button('Arrange').trigger('click')
  await button('Reset').trigger('click')
  await flushPromises()
  expect(view.text()).toContain("Couldn't reset the layout.")
  expect(view.findAll('h2').map(h => h.text())).toEqual(['This week', 'Plans to finish'])
  await button('Reset').trigger('click')
  await flushPromises()
  expect(view.findAll('h2').map(h => h.text())).toEqual(['This week'])
  expect(view.text()).toContain('Default layout')
  expect(view.text()).not.toContain("Couldn't reset the layout.")
})
