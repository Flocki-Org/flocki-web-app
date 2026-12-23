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
