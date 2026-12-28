import DialogComponent from '@/components/Widgets/Dialog.vue'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { defineComponent, h, type PropType } from 'vue'
import { beforeEach, expect, it, vi } from 'vitest'
import type { CreatedEventSeries, EventDraft, Recurrence } from '@/api/events'
import EventsCalendarView from './EventsCalendarView.vue'

const { create, occurrences, push } = vi.hoisted(() => ({
  create: vi.fn(), occurrences: vi.fn(), push: vi.fn(),
}))
vi.mock('@/api/events', async importOriginal => {
  const actual = await importOriginal<typeof import('@/api/events')>()
  return { ...actual, eventsApi: { create, occurrences, types: async () => [] } }
})
vi.mock('@/api/rosters', () => ({ rostersApi: { calendar: async () => [] } }))
vi.mock('@/accessSession', () => ({ hasPermission: () => true, canOpenRoute: () => true }))
vi.mock('@/axios', () => ({ axios: { get: async () => ({ data: { items: [] } }) } }))
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({ push }) }))

const base = { id: 47, startDate: '2026-11-02' }
const recurring: typeof base & { recurrence: Recurrence } = { ...base, recurrence: { frequency: 'weekly', weekdays: ['TH'], interval: 1, positions: [] } }
beforeEach(() => {
  vi.resetAllMocks()
  occurrences.mockResolvedValue([])
})

async function createFromCalendar(response: Partial<CreatedEventSeries>) {
  create.mockResolvedValue(response)
  const Form = defineComponent({
    props: { modelValue: { type: Object as PropType<EventDraft>, required: true } },
    emits: ['update:modelValue'],
    setup(props, { emit }) {
      return () => h('button', {
        type: 'button',
        onClick: () => emit('update:modelValue', {
          ...props.modelValue,
          title: 'Thursday study',
          eventTypeId: 2,
          startDate: base.startDate,
          groupId: 3,
          venueId: 8,
        }),
      }, 'Fill test event')
    },
  })
  const Dialog = defineComponent({
    props: { show: Boolean },
    emits: ['submit'],
    setup(props, { slots, emit }) {
      return () => props.show
        ? h('form', { onSubmit: (e: Event) => { e.preventDefault(); emit('submit') } }, [slots.default?.(), slots.controls?.()])
        : null
    },
  })
  const view = mount(EventsCalendarView, {
    global: { stubs: { RouterLink: RouterLinkStub, EventForm: Form, Dialog } },
  })
  await flushPromises()
  await view.findAll('button').find(b => b.text() === 'Add event')!.trigger('click')
  await view.findAll('button').find(b => b.text() === 'Fill test event')!.trigger('click')
  await view.get('form').trigger('submit')
  await flushPromises()
  return view
}

it('opens the first real meeting after creating a recurring group event, rather than the series start or next upcoming date', async () => {
  const view = await createFromCalendar({
    ...recurring, firstOccurrenceDate: '2026-11-05', nextDate: '2026-12-17',
  })
  expect(create).toHaveBeenCalledOnce()
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ venueId: 8, startDate: '2026-11-02' }))
  expect(push).toHaveBeenCalledWith({ name: 'event-occurrence', params: { seriesId: 47, date: '2026-11-05' } })
  view.unmount()
})

it.each([
  [recurring, '2026-11-12'],
  [base, '2026-11-02'],
])('uses a real date on older API deployments', async (result, date) => {
  const view = await createFromCalendar({ ...result, nextDate: '2026-11-12' })
  expect(push).toHaveBeenCalledWith({ name: 'event-occurrence', params: { seriesId: 47, date } })
  view.unmount()
})

it('keeps the calendar open with a saved notice when the series has no scheduled date', async () => {
  const view = await createFromCalendar({ ...recurring, firstOccurrenceDate: null })
  expect(push).not.toHaveBeenCalled()
  expect(occurrences).toHaveBeenCalledTimes(2)
  expect(view.get('[role="status"]').text()).toContain('Event saved, but there is no scheduled date to open.')
  expect(view.find('form').exists()).toBe(false)
  view.unmount()
})

it('reveals a busy day without starting event creation and filters locally', async () => {
  const date = (await import('dayjs')).default().format('YYYY-MM-DD')
  occurrences.mockResolvedValue(Array.from({length: 5}, (_, i) => ({
    key: String(i), seriesId: i+1, originalDate: date, date, title: 'Meeting ' + i, eventType: { name: 'Group' },
  })))
  const view = mount(EventsCalendarView, {
    global: { stubs: { RouterLink: RouterLinkStub, Dialog: true, EventForm: true } },
  })
  await flushPromises()
  expect(view.findAll('.calendar-entry')).toHaveLength(3)
  await view.get('.more-events').trigger('click')
  expect(view.findAll('.calendar-entry')).toHaveLength(5)
  expect(view.getComponent(DialogComponent).props('show')).toBe(false)
  await view.get('input[type="search"]').setValue('meeting 4')
  expect(view.findAll('.calendar-entry')).toHaveLength(1)
  expect(occurrences).toHaveBeenCalledTimes(1)
  view.unmount()
})
