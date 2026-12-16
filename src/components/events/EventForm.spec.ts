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

it('offers rotating venues only for grouped recurring series and leaves the meeting unconfirmed', async () => {
  const modelValue: EventDraft = {
    ...emptyDraft('2027-01-01'), groupId: 7, venueId: 0,
    recurrence: { frequency: 'weekly', interval: 1, weekdays: ['FR'], positions: [] },
  }
  const view = mount(EventForm, {
    props: { modelValue, mode: 'create' as 'create' | 'occurrence' | 'series', 'onUpdate:modelValue': (value: EventDraft) => view.setProps({ modelValue: value }) },
    global: {
      provide: { axios: { get: vi.fn((path: string) => Promise.resolve({ data: path === '/venues'
        ? [{ id: 0, name: 'Church' }, { id: 3, name: 'The Example home' }] : [] })) } },
      stubs: { DatePickerField: true, RecurrenceEditor: true },
    },
  })
  await flushPromises()
  const arrangement = view.findAll('select').find(select => select.text().includes('Rotating venues'))!
  await arrangement.setValue('rotating')
  const boxes = () => view.findAll('[aria-label="Possible venues"] input')
  expect(boxes()).toHaveLength(2)
  await boxes()[0].setValue(false)
  expect(boxes()[1].attributes('disabled')).toBeDefined()
  expect(draftPayload(view.props('modelValue'))).toMatchObject({ excludedVenueIds: [0] })
  await boxes()[0].setValue(true)
  expect(view.get('[aria-label="Possible venues"]').findAll('li').map(li => li.text())).toEqual(['Church', 'The Example home'])
  expect(view.find('#event-venue').exists()).toBe(false)
  const payload = draftPayload(view.props('modelValue'))
  expect(payload).toMatchObject({ venueMode: 'rotating', venueId: null })
  expect(payload).not.toHaveProperty('location')

  await view.setProps({ mode: 'occurrence' })
  expect(view.get('#event-venue').findAll('option').map(option => option.text())).toEqual([
    'No venue confirmed', 'Church', 'The Example home',
  ])
  await view.get('#event-venue').setValue('3')
  expect(view.props('modelValue').venueId).toBe(3)
  await view.get('#event-venue').setValue('')
  expect(view.props('modelValue').venueId).toBeNull()
  await view.setProps({ mode: 'series', modelValue: { ...modelValue, venueMode: 'fixed', venueId: null } })
  expect(view.get('#event-venue').attributes('required')).toBeUndefined()
  const seriesArrangement = view.findAll('select').find(select => select.text().includes('Rotating venues'))!
  await seriesArrangement.setValue('rotating')
  await boxes()[1].setValue(false)
  expect(draftPayload(view.props('modelValue'))).toMatchObject({ excludedVenueIds: [3] })
  await view.setProps({ canEditRotation: true, allowedVenues: [0] })
  expect(view.get('[aria-label="Possible venues"]').text()).toBe('Church')
  await view.findAll('button').find(button => button.text() === 'Edit rotation')!.trigger('click')
  expect(view.emitted('editRotation')).toHaveLength(1)
  await seriesArrangement.setValue('fixed')
  expect(view.get('#event-venue').attributes('required')).toBeDefined()
  expect(draftPayload(view.props('modelValue'))).not.toHaveProperty('requireFixedVenue')

  await view.setProps({ mode: 'create', modelValue: { ...modelValue, recurrence: null } })
  expect(view.text()).not.toContain('Rotating venues')
  expect(view.get('#event-venue').attributes('required')).toBeDefined()
})

it('limits confirmation to the venues eligible for that date', async () => {
  const view = mount(EventForm, {
    props: {
      modelValue: { ...emptyDraft('2029-02-11'), groupId: 2, venueMode: 'rotating' as const },
      mode: 'occurrence' as const, allowedVenues: [0],
    },
    global: {
      provide: { axios: { get: vi.fn().mockResolvedValue({ data: [{ id: 0, name: 'Church' }, { id: 4, name: 'Former host' }] }) } },
      stubs: { DatePickerField: true, RecurrenceEditor: true },
    },
  })
  await flushPromises()
  const options = () => view.findAll('option').map(o => o.text())
  expect(options()).toContain('Church')
  expect(options()).not.toContain('Former host')
  await view.setProps({ allowedVenues: [0, 4] })
  expect(options()).toContain('Former host')
})
