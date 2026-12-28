import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { expect, it, vi } from 'vitest'
import EventTypesView from './EventTypesView.vue'

vi.mock('@/accessSession', () => ({ hasPermission: () => true, canOpenRoute: () => true }))
vi.mock('@/axios', () => ({
  axios: {
    get: vi.fn(async (url: string) => ({
      data: url === '/departments'
        ? [{ id: 2, name: 'Bible Study', ministryType: 'bible-study' }]
        : [],
    })),
  },
}))

vi.mock('@/api/events', () => ({
  eventsApi: {
    types: vi.fn(async () => [{
      id: 8, name: 'Bible Study', colour: '#0369A1', hasOrderOfService: false, tracksAttendance: true,
      defaultLocation: 'address', displayOrder: 1, active: true, ministryIds: [2],
      defaultMinistryKeys: ['bible-study'],
    }]),
    createType: vi.fn(),
    updateType: vi.fn(),
    deleteType: vi.fn(),
  },
}))

it('shows ministry links and the default link for the matching ministry type', async () => {
  const empty = { template: '<div />' }
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { name: 'events', path: '/events', component: empty },
    { name: 'event-types', path: '/events/types', component: EventTypesView },
  ] })
  await router.push('/events/types')
  const view = mount(EventTypesView, { global: { plugins: [router], stubs: { Toaster: true, LoadingIndicator: true } } })
  await flushPromises()
  expect(view.text()).toContain('Bible Study')
  expect(view.text()).toContain('Default for this ministry type')
  expect(view.get('input[type="checkbox"]').element).toBeTruthy()
  const boxes = view.findAll('input[type="checkbox"]')
  expect(boxes.some(box => (box.element as HTMLInputElement).checked)).toBe(true)
  view.unmount()
})

it('waits for ministry links and offers a retry instead of editing an empty list', async () => {
  const { axios } = await import('@/axios')
  vi.mocked(axios.get).mockRejectedValueOnce(Error('offline'))
  const view = mount(EventTypesView, { global: { stubs: { Toaster: true, LoadingIndicator: true, RouterLink: true } } })
  expect(view.find('form').exists()).toBe(false)
  await flushPromises()
  expect(view.find('form').exists()).toBe(false)
  await view.get('[role=alert] button').trigger('click')
  await flushPromises()
  expect(view.find('form').exists()).toBe(true)
  expect(view.text()).toContain('Bible Study')
  view.unmount()
})
