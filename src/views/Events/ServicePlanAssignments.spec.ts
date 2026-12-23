import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { eventsApi, type Plan } from '@/api/events'
import ServicePlanView from './ServicePlanView.vue'

const { load } = vi.hoisted(() => ({ load: vi.fn() }))
vi.mock('@/api/rosters', async () => {
  const actual = await vi.importActual<typeof import('@/api/rosters')>('@/api/rosters')
  return { ...actual, rostersApi: { ...actual.rostersApi, load } }
})
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { seriesId: '1', date: '2026-12-27' }, fullPath: '/plan' }),
  useRouter: () => ({}),
  onBeforeRouteLeave: vi.fn(),
  onBeforeRouteUpdate: vi.fn(),
}))

const plan: Plan = {
  occurrence: {
    key: '1:2026-12-27', seriesId: 1, originalDate: '2026-12-27', date: '2026-12-27',
    status: 'scheduled', title: 'Sunday Morning Service', allDay: false, isRecurring: false, scheduleLabel: '',
    location: { useChurchAddress: true }, overriddenFields: [], planItemCount: 1,
    eventType: {
      id: 1, name: 'Service', hasOrderOfService: true, tracksAttendance: false,
      defaultLocation: 'church', displayOrder: 1, active: true,
    },
  },
  canEditSongs: false, canDelete: false, editableSongGroupIds: [], initialised: true, totalMinutes: 3,
  canEdit: true, canFinalise: true, status: 'draft',
  serviceLeader: { id: 3, name: 'Alex' },
  rosteredWorshipTeam: null,
  items: [{ itemType: 'song', title: 'Doxology', personId: null, personName: null, durationMinutes: 3, notes: null, scriptureReference: null, songId: 1, songKey: 'G' }],
  rosterCoverage: [
    { ministryId: 2, ministryKey: 'custom:worship', name: 'Worship Team', state: 'cover', requested: false, canRequest: true, canOpenRoster: true, duties: [] },
  ],
}

it('shows the service leader for display and defaults songs to the rostered worship team', async () => {
  vi.spyOn(eventsApi, 'plan').mockResolvedValue(plan)
  load.mockResolvedValue({
    ministryName: 'Worship Team', ministryType: 'custom:worship', canEdit: true, people: [],
    teams: [{ id: 4, name: 'Worship Team Group 1' }],
    services: [], slots: [],
    lineups: [{ id: 4, series: 1, day: '2026-12-27', team: 4, revision: 1, draft: false, liveTeam: 4, seats: [], live: [] }],
  })
  const view = mount(ServicePlanView, { global: {
    provide: { axios: { get: vi.fn().mockResolvedValue({ data: { items: [] } }) } },
    stubs: {
      RouterLink: RouterLinkStub, WatchOccurrence: true, ServiceHandover: true,
      ServicePlanReadiness: true, ServiceSundayView: true, ServicePlanPrint: true, PersonAvatar: true,
    },
  } })
  await flushPromises()
  expect(view.get('[aria-label="Service leader"]').text()).toContain('Alex')
  expect(view.get('[aria-label="Service leader"]').find('select').exists()).toBe(false)
  expect(view.get('[aria-label="Service leader"]').find('button').exists()).toBe(false)
  expect(view.text()).not.toContain('People & rosters')
  expect(view.find('[aria-label="Service worship team"]').exists()).toBe(false)
  expect(view.text()).toContain('Worship Team Group 1')
  await view.get('button[id^="plan-toggle-"]').trigger('click')
  expect(view.text()).toContain('Managed in the ministry roster')
  expect(load).toHaveBeenCalledWith(2, '2026-12-27', '2026-12-27')
  view.unmount()
  vi.restoreAllMocks()
})

function leaderPlan(items: Plan['items']): Plan {
  return { ...plan, items, rosteredWorshipTeam: null, rosterCoverage: [] }
}

function mountPlan() {
  return mount(ServicePlanView, { global: {
    provide: { axios: { get: vi.fn().mockResolvedValue({ data: { items: [] } }) } },
    stubs: {
      RouterLink: RouterLinkStub, WatchOccurrence: true, ServiceHandover: true,
      ServicePlanReadiness: true, ServiceSundayView: true, ServicePlanPrint: true, PersonAvatar: true,
    },
  } })
}

it('defaults unassigned leader items to the service leader already on the plan', async () => {
  vi.spyOn(eventsApi, 'plan').mockResolvedValue(leaderPlan([
    { itemType: 'call_to_worship_reading', title: 'Call to Worship', personId: null, personName: null, durationMinutes: 3, notes: null, scriptureReference: null },
    { itemType: 'reading', title: 'Reading', personId: null, personName: null, durationMinutes: 3, notes: null, scriptureReference: 'John 1' },
    { itemType: 'notices', title: 'Notices', personId: null, personName: null, durationMinutes: 5, notes: null, scriptureReference: null },
    { itemType: 'communion', title: 'Communion', personId: null, personName: null, durationMinutes: 10, notes: null, scriptureReference: null },
    { itemType: 'offering', title: 'Offering', personId: null, personName: null, durationMinutes: 5, notes: null, scriptureReference: null },
    { itemType: 'prayer', title: 'Corporate prayer', personId: null, personName: null, durationMinutes: 5, notes: null, scriptureReference: null },
    { itemType: 'prayer', title: 'Opening prayer', personId: null, personName: null, durationMinutes: 5, notes: null, scriptureReference: null },
  ]))
  vi.spyOn(eventsApi, 'savePlan').mockImplementation(async (_series, _date, _status, items) => leaderPlan(items))
  const view = mountPlan()
  await flushPromises()
  const rows = view.findAll('button[id^="plan-toggle-"]')
  expect(rows).toHaveLength(7)
  for (const row of rows) expect(row.text()).toContain('Alex')
  expect(rows[6].text()).toContain('Opening prayer')
  expect(view.get('[aria-label="Service leader"]').find('select').exists()).toBe(false)
  view.unmount()
  vi.restoreAllMocks()
})

it('defaults a leader item added after the service leader is set', async () => {
  vi.spyOn(eventsApi, 'plan').mockResolvedValue(leaderPlan([
    { itemType: 'song', title: 'Doxology', personId: null, personName: null, durationMinutes: 3, notes: null, scriptureReference: null, songId: 1, songKey: 'G' },
  ]))
  vi.spyOn(eventsApi, 'savePlan').mockImplementation(async (_series, _date, _status, items) => leaderPlan(items))
  HTMLDialogElement.prototype.showModal = vi.fn()
  HTMLDialogElement.prototype.close = vi.fn()
  const view = mountPlan()
  await flushPromises()
  await view.findAll('button').find(button => button.text() === '+ Add item')!.trigger('click')
  await view.findAll('button').find(button => button.text() === 'Notices')!.trigger('click')
  await flushPromises()
  const notices = view.findAll('button[id^="plan-toggle-"]').find(row => row.text().includes('Notices'))
  expect(notices?.text()).toContain('Alex')
  await view.findAll('button').find(button => button.text() === '+ Add item')!.trigger('click')
  await view.findAll('button').find(button => button.text() === 'Prayer')!.trigger('click')
  await flushPromises()
  const prayer = view.findAll('button[id^="plan-toggle-"]').find(row => row.text().includes('Prayer'))
  expect(prayer?.text()).toContain('Alex')
  await view.findAll('button').find(button => button.text() === '+ Add item')!.trigger('click')
  await view.findAll('button').find(button => button.text() === 'Call To Worship Scripture Reading')!.trigger('click')
  await flushPromises()
  const callToWorship = view.findAll('button[id^="plan-toggle-"]').find(row => row.text().includes('Call To Worship Scripture Reading'))
  expect(callToWorship?.text()).toContain('Alex')
  view.unmount()
  vi.restoreAllMocks()
})

it('leaves a leader item assigned to someone else unchanged', async () => {
  vi.spyOn(eventsApi, 'plan').mockResolvedValue(leaderPlan([
    { itemType: 'reading', title: 'Reading', personId: 9, personDisplayName: 'Sam', personName: null, durationMinutes: 3, notes: null, scriptureReference: 'John 1' },
    { itemType: 'prayer', title: 'Corporate prayer', personId: 9, personDisplayName: 'Sam', personName: null, durationMinutes: 5, notes: null, scriptureReference: null },
    { itemType: 'offering', title: 'Offering', personId: null, personName: null, durationMinutes: 5, notes: null, scriptureReference: null },
  ]))
  vi.spyOn(eventsApi, 'savePlan').mockImplementation(async (_series, _date, _status, items) => leaderPlan(items))
  const view = mountPlan()
  await flushPromises()
  const rows = view.findAll('button[id^="plan-toggle-"]')
  expect(rows[0].text()).toContain('Sam')
  expect(rows[0].text()).not.toContain('Alex')
  expect(rows[1].text()).toContain('Sam')
  expect(rows[2].text()).toContain('Alex')
  view.unmount()
  vi.restoreAllMocks()
})

it('lets a defaulted prayer assignment be changed', async () => {
  vi.spyOn(eventsApi, 'plan').mockResolvedValue(leaderPlan([
    { itemType: 'prayer', title: 'Opening prayer', personId: null, personName: null, durationMinutes: 5, notes: null, scriptureReference: null },
  ]))
  vi.spyOn(eventsApi, 'savePlan').mockImplementation(async (_series, _date, _status, items) => leaderPlan(items))
  const view = mountPlan()
  await flushPromises()
  const row = view.get('button[id^="plan-toggle-"]')
  expect(row.text()).toContain('Alex')
  await row.trigger('click')
  await view.findAll('button').find(button => button.text() === 'Change')!.trigger('click')
  await flushPromises()
  expect(view.get('button[id^="plan-toggle-"]').text()).not.toContain('Alex')
  await view.get('input[placeholder="Guest name"]').setValue('Sam')
  await flushPromises()
  expect(view.get('button[id^="plan-toggle-"]').text()).toContain('Sam')
  expect(view.get('button[id^="plan-toggle-"]').text()).not.toContain('Alex')
  view.unmount()
  vi.restoreAllMocks()
})
