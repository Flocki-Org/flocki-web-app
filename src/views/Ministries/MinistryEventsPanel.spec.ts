import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, expect, it, vi } from 'vitest'
import { setAccessIdentity } from '@/accessSession'
import MinistryEventsPanel from './MinistryEventsPanel.vue'

const { updateSeries, seriesList, occurrences } = vi.hoisted(() => ({
  updateSeries: vi.fn(async () => ({})),
  seriesList: vi.fn(async () => [
    {
      id: 11, title: 'Tuesday study', scheduleLabel: 'Weekly', nextDate: '2026-12-22',
      eventType: { id: 8, name: 'Bible Study', ministryIds: [1] },
      groupId: null, groupName: null, venueId: 18, venue: { id: 18, name: 'Hall' },
    },
    {
      id: 12, title: 'Youth night', scheduleLabel: 'Weekly', nextDate: '2026-12-23',
      eventType: { id: 9, name: 'Youth / Kids', ministryIds: [] },
      groupId: 4, groupName: 'Cedar', venueId: 0, venue: { id: 0, name: 'Church' },
    },
  ]),
  occurrences: vi.fn(async ({ start }: { start: string }) => start >= '2026-12-21'
    ? [
        { key: '11:2026-12-22', seriesId: 11, date: '2026-12-22', originalDate: '2026-12-22' },
        { key: '12:2026-12-23', seriesId: 12, date: '2026-12-23', originalDate: '2026-12-23' },
      ]
    : [{ key: '11:2026-12-15', seriesId: 11, date: '2026-12-15', originalDate: '2026-12-15' }]),
}))

vi.mock('@/api/events', () => ({
  eventsApi: {
    types: vi.fn(async () => [{ id: 8, name: 'Bible Study', ministryIds: [1] }]),
    seriesList,
    occurrences,
    updateSeries,
  },
}))

afterEach(() => {
  setAccessIdentity(null)
  updateSeries.mockClear()
  seriesList.mockClear()
  occurrences.mockClear()
})

it('lists linked series and dates, and asks for a venue when the new group has not approved it', async () => {
  setAccessIdentity({
    user: { id: 1, firstName: 'Pat', lastName: 'Smith', email: 'pat@example.org' },
    grants: [{ permission: 'events.edit', scope: 'global' }], roles: [], superadmin: false,
  })
  const empty = { template: '<div />' }
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { name: 'event-occurrence', path: '/events/:seriesId/:date', component: empty },
    { path: '/:pathMatch(.*)*', component: empty },
  ] })
  const get = vi.fn(async () => ({ data: [{ id: 0, name: 'Church' }] }))
  const view = mount(MinistryEventsPanel, {
    props: { ministryId: 1, ministry: { id: 1, groups: [{ id: 4, name: 'Cedar' }], eventTypeIds: [8] } },
    global: {
      plugins: [router],
      provide: { axios: { get } },
      stubs: { Dialog: { props: ['show', 'title'], emits: ['submit', 'close'], template: '<section v-if="show"><form @submit.prevent="$emit(\'submit\')"><slot /><slot name="controls" /></form></section>' }, Button: { props: ['type'], template: '<button :type="type || \'button\'"><slot /></button>' } },
    },
  })
  await flushPromises()
  expect(seriesList).toHaveBeenCalledWith({ ministryId: 1 })
  expect(occurrences).toHaveBeenCalledWith(expect.objectContaining({ ministryId: 1 }))
  expect(view.text()).toContain('Tuesday study')
  expect(view.text()).toContain('Youth night')
  expect(view.text()).toContain('2026-12-22')
  expect(view.text()).toContain('2026-12-23')
  expect(view.text()).toContain('Linking a group applies to every date in the series.')
  await view.get('button').trigger('click')
  await flushPromises()
  expect(view.text()).toContain('The group applies to the whole series')
  await view.get('select').setValue(4)
  await flushPromises()
  expect((view.get('select').element as HTMLSelectElement).value).toBe('4')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(view.text()).toContain('not approved for that group')
  expect(updateSeries).not.toHaveBeenCalled()
  view.unmount()
})
