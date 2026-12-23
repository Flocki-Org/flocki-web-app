import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { eventsApi, type Plan } from '@/api/events'
import ServicePlanView from './ServicePlanView.vue'

vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { seriesId: '7', date: '2027-01-10' }, fullPath: '/plan' }),
  useRouter: () => ({}),
  onBeforeRouteLeave: vi.fn(),
  onBeforeRouteUpdate: vi.fn(),
}))

it('shows actual roster replies, removes manual responses and allows finalising with replies outstanding', async () => {
  const plan: Plan = {
    occurrence: {
      key: '7:2027-01-10', seriesId: 7, originalDate: '2027-01-10', date: '2027-01-10',
      status: 'scheduled', title: 'Sunday', allDay: false, isRecurring: false, scheduleLabel: '',
      location: { useChurchAddress: true }, overriddenFields: [], planItemCount: 1,
      eventType: {
        id: 1, name: 'Service', hasOrderOfService: true, tracksAttendance: false,
        defaultLocation: 'church', displayOrder: 1, active: true,
      },
    },
    canEditSongs: false, canDelete: false, editableSongGroupIds: [], initialised: true, totalMinutes: 0,
    canEdit: true, canFinalise: true, status: 'draft',
    leadingMinistryId: 4, leadingRoster: true, serviceLeader: { id: 3, name: 'Alex' },
    leaderSlotId: 5, leaderResponseExpected: false,
    items: [{ itemType: 'custom', personId: 3, personDisplayName: 'Alex', title: 'Welcome',
      assignmentResponse: { status: 'confirmed', assignee: { personId: 3, personName: null, groupId: null } } }],
    rosterDuties: [
      { id: 8, personId: 1, personName: 'Sam', label: 'Guitar', ministry: 'Music', responseExpected: true },
      { id: 9, personId: 2, personName: 'Robin', label: 'Keys', ministry: 'Music', responseExpected: false },
    ],
  }
  vi.spyOn(eventsApi, 'plan').mockResolvedValue(plan)
  const save = vi.spyOn(eventsApi, 'savePlan').mockResolvedValue({ ...plan, status: 'final' })
  const options = { global: {
    provide: { axios: { get: vi.fn().mockResolvedValue({ data: [] }) } },
    stubs: {
      RouterLink: RouterLinkStub, WatchOccurrence: true, ServiceHandover: true,
      ServicePlanReadiness: true, ServiceSundayView: true, ServicePlanPrint: true, PersonAvatar: true,
    },
  } } as const
  const view = mount(ServicePlanView, options)
  await flushPromises()
  expect(view.text()).toContain('Ministry Rosters')
  expect(view.text()).toContain('Service leader')
  expect(view.text()).toContain('Alex')
  expect(view.text()).not.toContain('People & rosters')
  expect(view.text()).not.toContain('Choose a leader')
  expect(view.find('[aria-label="Service worship team"]').exists()).toBe(false)
  expect(view.text()).not.toContain('Ministry coverage')
  expect(view.get('[aria-label="Service leader"]').text()).toContain('Alex')
  expect(view.get('[aria-label="Service leader"]').find('select').exists()).toBe(false)
  const rosterSection = view.get('[aria-label="Ministry Rosters"]')
  expect(rosterSection.attributes('open')).toBeDefined()
  expect(rosterSection.get('summary').text()).toContain('Music')
  const music = rosterSection.findAll('ul details').find(row => row.text().includes('Music'))
  expect(music?.attributes('open')).toBeDefined()
  expect(view.text()).toContain('1 awaiting reply')
  expect(view.text().match(/Reply optional/g)).toHaveLength(2)
  expect(view.text()).not.toContain('Assignment: Confirmed')
  await view.get('button[id^="plan-toggle-"]').trigger('click')
  expect(view.text()).not.toMatch(/Assignment response|Response received/)
  await view.findAll('button').find(b => b.text() === 'Mark final')!.trigger('click')
  await flushPromises()
  expect(save.mock.calls[0]?.[2]).toBe('final')
  view.unmount()

  plan.rosterCoverage = [{ ministryId: 2, name: 'Music', state: 'cover', requested: false,
    duties: [], canRequest: true, canOpenRoster: false }]
  const gap = mount(ServicePlanView, options)
  await flushPromises()
  expect(gap.text()).toContain('Ministry Rosters')
  expect(gap.text()).toContain('Needs cover')
  expect(gap.text()).toContain('Request cover')
  const gapSection = gap.get('[aria-label="Ministry Rosters"]')
  expect(gapSection.attributes('open')).toBeDefined()
  const gapRow = gapSection.findAll('ul details').find(row => row.text().includes('Music'))
  expect(gapRow?.attributes('open')).toBeDefined()
  await gap.findAll('button').find(b => b.text() === 'Mark final')!.trigger('click')
  await flushPromises()
  expect(save.mock.calls.at(-1)?.[2]).toBe('final')
  gap.unmount()
  vi.restoreAllMocks()
})
