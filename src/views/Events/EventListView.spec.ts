import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { beforeEach, expect, it, vi } from 'vitest'
import type { EventSeries, Occurrence } from '@/api/events'
import { setAccessIdentity } from '@/accessSession'
import EventListView from './EventListView.vue'
import EventOccurrenceView from './EventOccurrenceView.vue'

const { occurrences, occurrence, series } = vi.hoisted(() => ({
  occurrences: vi.fn(), occurrence: vi.fn(), series: vi.fn(),
}))
vi.mock('@/api/events', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/api/events')>(),
  eventsApi: { occurrences, occurrence, series },
}))
vi.mock('@/axios', () => ({ axios: {} }))

const eventType = {
  id: 2, name: 'Bible study', hasOrderOfService: false, tracksAttendance: false,
  defaultLocation: 'address', displayOrder: 0, active: true,
} as const
const thursday: Occurrence = {
  key: '41:2026-12-17', seriesId: 41, originalDate: '2026-12-17', date: '2026-12-18',
  title: 'Thursday study', eventType, groupName: 'North group', isRecurring: true,
  startTime: '19:00', allDay: false, location: { useChurchAddress: false },
  scheduleLabel: 'Weekly on Thursday', status: 'scheduled', overriddenFields: ['date'], planItemCount: 0,
}
const later: Occurrence = {
  ...thursday, key: '41:2026-12-24', date: '2026-12-24', originalDate: '2026-12-24',
}
const once: Occurrence = {
  ...thursday, key: '42:2026-12-17', seriesId: 42, title: 'Welcome lunch',
  date: '2026-12-17', isRecurring: false, scheduleLabel: 'Once-off',
}
const seriesResult: EventSeries = {
  ...thursday, id: thursday.seriesId, startDate: '2026-12-14',
  recurrence: { frequency: 'weekly', interval: 1, weekdays: ['TH'], positions: [] },
}

beforeEach(() => {
  vi.resetAllMocks()
  setAccessIdentity({
    user: { id: 1, firstName: 'Test', lastName: 'Editor', email: 'test@example.com' },
    superadmin: false, grants: [{ permission: 'events.edit', scope: 'global' }], roles: [],
  })
  occurrences.mockResolvedValue([later, thursday, once])
  occurrence.mockResolvedValue(thursday)
  series.mockResolvedValue(seriesResult)
})

const DialogStub = defineComponent({
  props: { show: Boolean, title: String },
  setup(props) { return () => props.show ? h('div', { role: 'dialog' }, props.title) : null },
})

async function open(path = '/events/list') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/events', name: 'events', component: { template: '<div>Calendar</div>' } },
      { path: '/events/list', name: 'event-list', component: EventListView },
      { path: '/events/:seriesId/:date', name: 'event-occurrence', component: EventOccurrenceView },
    ],
  })
  await router.push(path)
  const view = mount(RouterView, {
    global: { plugins: [router], stubs: { Dialog: DialogStub, EventForm: true, WatchOccurrence: true, Toaster: true } },
  })
  await flushPromises()
  return { view, router }
}

it('shows upcoming dates in order and groups repeated dates into one searchable series', async () => {
  const { view, router } = await open()
  expect(occurrences).toHaveBeenCalledWith(expect.objectContaining({ includeCancelled: false }))
  expect(view.findAll('li').map(row => row.get('a').text())).toEqual(['Welcome lunch', 'Thursday study', 'Thursday study'])
  await router.push('/events/list?view=recurring')
  await flushPromises()
  expect(view.findAll('li')).toHaveLength(1)
  expect(view.get('li').text()).toContain('Fri, 18 Dec 2026')
  expect(view.get('li').text()).toContain('Weekly on Thursday')
  await view.get('input[type=search]').setValue('North group')
  expect(view.findAll('li')).toHaveLength(1)
  await view.get('input[type=search]').setValue('not present')
  expect(view.text()).toContain('No events match your search.')
  view.unmount()
})

it('opens the real occurrence using its original date and launches the series editor', async () => {
  const { view, router } = await open('/events/list?view=recurring')
  await view.get('a[aria-label="Edit series: Thursday study"]').trigger('click')
  await flushPromises()
  expect(occurrence).toHaveBeenCalledExactlyOnceWith(41, '2026-12-17')
  expect(view.get('[role="dialog"]').text()).toBe('Edit the series')
  expect(router.currentRoute.value.query.edit).toBeUndefined()
  expect(view.get('a[aria-label="Back to event list"]').attributes('href')).toBe('/events/list?view=recurring')
  view.unmount()
})

it('opens the date editor from Upcoming but omits edit links for a viewer', async () => {
  const { view, router } = await open()
  await view.get('a[aria-label="Edit date: Thursday study"]').trigger('click')
  await flushPromises()
  expect(view.get('[role="dialog"]').text()).toBe('Edit this date')
  setAccessIdentity(null)
  await router.push('/events/list')
  await flushPromises()
  expect(view.find('a[aria-label^="Edit date"]').exists()).toBe(false)
  expect(view.get('li a').text()).toBe('Welcome lunch')
  view.unmount()
})

it('ignores a stale range result and can retry a failed request', async () => {
  let resolveOlder!: (data: Occurrence[]) => void
  occurrences.mockReturnValueOnce(new Promise<Occurrence[]>(resolve => { resolveOlder = resolve }))
    .mockRejectedValueOnce(new Error('unavailable'))
    .mockResolvedValueOnce([once])
  const { view } = await open()
  await view.get('select').setValue('365')
  await flushPromises()
  resolveOlder([thursday])
  await flushPromises()
  expect(view.get('[role="alert"]').text()).toContain("Couldn't load events.")
  expect(view.text()).not.toContain(thursday.title)
  await view.get('[role="alert"] button').trigger('click')
  await flushPromises()
  expect(view.get('li').text()).toContain(once.title)
  view.unmount()
})

it('can jump straight to dates beyond the default look-ahead', async () => {
  const { view } = await open()
  occurrences.mockResolvedValueOnce([])
  await view.get('#event-list-from-date').setValue('2035-06-01')
  await flushPromises()
  expect(occurrences).toHaveBeenLastCalledWith({
    start: '2035-06-01', end: '2035-08-29', includeCancelled: false,
  })
  expect(view.text()).toContain('No upcoming events in this period.')
  view.unmount()
})

it('marks recurring occurrences but not one-off events in the same Upcoming list', async () => {
  const { view } = await open()
  const [oneOff, firstMeeting, laterMeeting] = view.findAll('li')
  const marker = '[role="img"][aria-label="Recurring event"]'
  expect(oneOff!.find(marker).exists()).toBe(false)
  expect(firstMeeting!.get(marker).get('title').text()).toBe('Recurring event')
  expect(laterMeeting!.find(marker).exists()).toBe(true)
  view.unmount()
})

it('finds the first series occurrence matching a rotating venue', async () => {
  occurrences.mockResolvedValue([thursday, { ...later, venue: { name: 'West hall' } }])
  const { view } = await open('/events/list?view=recurring')
  await view.get('input[type=search]').setValue('west hall')
  expect(view.findAll('li')).toHaveLength(1)
  expect(view.get('li time').attributes('datetime')).toBe(later.date)
  expect(view.get('li a').attributes('href')).toContain(later.originalDate)
  view.unmount()
})
