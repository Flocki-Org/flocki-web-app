import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { draftPayload, emptyDraft, type EventDraft } from '@/api/events'
import EventForm from './EventForm.vue'

it('requires public visibility for immediate display and clears it when hidden', async () => {
  const view = mount(EventForm, {
    props: {
      modelValue: emptyDraft('2027-01-01'),
      mode: 'create' as const,
      'onUpdate:modelValue': (draft: EventDraft) => view.setProps({ modelValue: draft }),
    },
    global: {
      provide: { axios: { get: vi.fn().mockResolvedValue({ data: [] }) } },
      stubs: { DatePickerField: true, RecurrenceEditor: true },
    },
  })
  await flushPromises()
  const [visible, immediate] = view.findAll('fieldset')[0].findAll('input')
  expect(immediate.attributes('disabled')).toBeDefined()
  await visible.setValue(true)
  await immediate.setValue(true)
  await view.get('#website-details').setValue('Welcome')
  expect(draftPayload(view.props('modelValue'))).toMatchObject({
    websitePublic: true, websiteImmediate: true, websiteDetails: 'Welcome',
  })
  await visible.setValue(false)
  expect(immediate.attributes('disabled')).toBeDefined()
  expect(view.props('modelValue').websiteImmediate).toBe(false)
})

it('limits a group meeting to its approved venues and keeps an Online link per event', async () => {
  const draft = { ...emptyDraft('2027-01-01'), groupId: 7, venueName: 'Church' }
  const get = vi.fn((path: string) => Promise.resolve({
    data: path === '/venues' ? [
      { id: 0, name: 'Church', addressSource: 'church' },
      { id: 6, name: 'The Example home', addressSource: 'person', address: null },
      { id: -1, name: 'Online', addressSource: 'online' },
    ] : [],
  }))
  const view = mount(EventForm, {
    props: {
      modelValue: draft,
      mode: 'occurrence' as const,
      'onUpdate:modelValue': (value: EventDraft) => view.setProps({ modelValue: value }),
    },
    global: {
      provide: { axios: { get } },
      stubs: { DatePickerField: true, RecurrenceEditor: true },
    },
  })
  await flushPromises()
  expect(get).toHaveBeenCalledWith('/venues', expect.objectContaining({ params: { group_id: 7 } }))
  const select = view.get('#event-venue')
  expect(select.findAll('option').map(option => option.text())).toEqual([
    'Use the series venue', 'Church', 'The Example home', 'Online',
  ])
  expect(view.text()).toContain('Current venue: Church')
  await select.setValue('-1')
  await view.get('[aria-label="Online meeting link"]').setValue('https://meeting.example.org/new')
  expect(draftPayload(view.props('modelValue'))).toMatchObject({
    venueId: -1, location: { onlineUrl: 'https://meeting.example.org/new' },
  })
  await select.setValue('0')
  expect(draftPayload(view.props('modelValue')).venueId).toBe(0)
  await select.setValue('')
  expect(draftPayload(view.props('modelValue')).venueId).toBeNull()
})

it('leaves legacy locations intact when a venue catalogue is unavailable', async () => {
  const modelValue = { ...emptyDraft('2027-01-01'), eventTypeId: 3, location: { useChurchAddress: true, venue: 'Main auditorium' } }
  const view = mount(EventForm, {
    props: { modelValue, mode: 'series' },
    global: {
      provide: {
        axios: {
          get: vi.fn((path: string) => path === '/venues'
            ? Promise.reject({ response: { status: 404 } })
            : Promise.resolve({ data: [] })),
        },
      },
      stubs: { DatePickerField: true, RecurrenceEditor: true },
    },
  })
  await flushPromises()
  expect(view.find('#event-venue').exists()).toBe(false)
  expect((view.get('input[placeholder="Venue, such as Main auditorium"]').element as HTMLInputElement).value).toBe('Main auditorium')
  expect(draftPayload(view.props('modelValue')).venueId).toBeUndefined()
})

it('requires a single approved venue instead of a new free-text address on a new group meeting', async () => {
  const modelValue = { ...emptyDraft('2027-01-01'), eventTypeId: 1, groupId: 7 }
  const view = mount(EventForm, {
    props: { modelValue, mode: 'create' as const },
    global: {
      provide: {
        axios: {
          get: vi.fn((path: string) => Promise.resolve({ data: path === '/venues'
            ? [{ id: 0, name: 'Church' }, { id: 3, name: 'Approved meeting room' }] : [] })),
        },
      },
      stubs: { DatePickerField: true, RecurrenceEditor: true },
    },
  })
  await flushPromises()
  expect(view.get('#event-venue').attributes('required')).toBeDefined()
  expect(view.get('#event-venue').findAll('option').map(option => option.text())).toEqual([
    'Choose a venue', 'Church', 'Approved meeting room',
  ])
  expect(view.find('input[placeholder="Venue, such as Main auditorium"]').exists()).toBe(false)
})
