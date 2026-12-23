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
  const staffing = view.get('details')
  expect(staffing.attributes('open')).toBeUndefined()
  expect(staffing.get('summary').text()).toContain('1 awaiting reply')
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
  expect(gap.get('details').attributes('open')).toBeDefined()
  expect(gap.get('summary').text()).toContain('Needs cover · Music')
  gap.unmount()
  vi.restoreAllMocks()
})
