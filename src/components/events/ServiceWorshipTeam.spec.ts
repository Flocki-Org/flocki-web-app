import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import ServiceWorshipTeam from './ServiceWorshipTeam.vue'
import { serviceWorshipTeam, type WorshipTeamPlan } from '@/utils/serviceWorshipTeam'
import { currentAssignmentResponse, serviceItemAssignee, type PlanItem } from '@/api/events'

const morning = { id: 5, name: 'Morning Worship' }
const evening = { id: 7, name: 'Evening Worship' }
const draft: WorshipTeamPlan = {
  status: 'draft', worshipTeamOptions: [morning, evening], rosteredWorshipTeam: morning,
  effectiveWorshipTeamGroupId: morning.id, effectiveWorshipTeamGroupName: morning.name,
}

it('follows the roster without emitting an override and offers only Worship ministry teams in the dropdown', async () => {
  const view = mount(ServiceWorshipTeam, { props: { plan: draft, modelValue: null, canEdit: true } })
  expect(view.findAll('option').map(option => option.text())).toEqual(['Morning Worship', 'Evening Worship'])
  expect(view.get('select').element.value).toBe(String(morning.id))
  expect(view.emitted('update:modelValue')).toBeUndefined()
  await view.get('select').setValue(String(evening.id))
  expect(view.emitted('update:modelValue')).toEqual([[evening.id]])
  await view.setProps({ modelValue: evening.id })
  await view.get('select').setValue(String(morning.id))
  expect(view.emitted('update:modelValue')).toEqual([[evening.id], [null]])
})

it('leaves an override in place and lets an editor restore the roster default', async () => {
  const view = mount(ServiceWorshipTeam, { props: { plan: draft, modelValue: evening.id, canEdit: true } })
  expect(view.get('[role=status]').text()).toContain('The Worship roster has Morning Worship for this service. The plan is using Evening Worship.')
  expect(view.emitted('update:modelValue')).toBeUndefined()
  await view.get('button').trigger('click')
  expect(view.emitted('update:modelValue')).toEqual([[null]])
  await view.setProps({ modelValue: null })
  expect(view.find('[role=status]').exists()).toBe(false)
})

it('keeps a stored out-of-ministry choice visible but not selectable, without exposing the wider directory', () => {
  const plan = { ...draft, worshipTeamGroupId: 42, worshipTeamGroupName: 'Old team' }
  const view = mount(ServiceWorshipTeam, { props: { plan, modelValue: 42, canEdit: true } })
  expect(view.get('option:disabled').text()).toBe('Old team')
  expect(view.findAll('option:not(:disabled)').map(option => option.text())).toEqual(['Morning Worship', 'Evening Worship'])
})

it('does not invent a suggested team when the roster does not return a unique match', () => {
  const view = mount(ServiceWorshipTeam, { props: { plan: { ...draft, rosteredWorshipTeam: null, effectiveWorshipTeamGroupId: null }, modelValue: null, canEdit: true } })
  expect(view.get('option').text()).toBe('No team selected')
  expect(view.find('button').exists()).toBe(false)
  expect(view.find('[role=status]').exists()).toBe(false)
})

it('preserves a final plan and applies the newly rostered team only through an explicit editor action', async () => {
  const plan = { ...draft, status: 'final' as const, worshipTeamGroupId: evening.id, worshipTeamGroupName: evening.name }
  const view = mount(ServiceWorshipTeam, { props: { plan, modelValue: evening.id, canEdit: false } })
  expect(view.find('select').exists()).toBe(false)
  expect(view.find('button').exists()).toBe(false)
  expect(view.get('[role=status]').text()).toContain('The plan is using Evening Worship.')
  await view.setProps({ canEdit: true })
  await view.get('button').trigger('click')
  expect(view.emitted('update:modelValue')).toEqual([[morning.id]])
  expect(serviceWorshipTeam({ ...plan, worshipTeamGroupId: null, effectiveWorshipTeamGroupId: null }, null)).toBeNull()
})

it('uses the effective team for song inheritance and responses but never overrides an individual song assignment', () => {
  const song: PlanItem = { itemType: 'song', title: 'Example song', personId: null, personName: null, durationMinutes: 3, notes: null, scriptureReference: null, songId: 1, songKey: 'G' }
  const effective = serviceWorshipTeam(draft, null)?.id
  const inherited = serviceItemAssignee(song, effective)
  expect(inherited?.groupId).toBe(morning.id)
  expect(serviceItemAssignee({ ...song, assignedGroupId: 24 }, effective)?.groupId).toBe(24)
  expect(serviceItemAssignee({ ...song, skipWorshipTeamDefault: true }, effective)).toBeNull()
  expect(serviceItemAssignee({ ...song, itemType: 'prayer' }, effective)).toBeNull()

  const response = { status: 'confirmed' as const, note: null, assignee: inherited! }
  expect(currentAssignmentResponse({ ...song, assignmentResponse: response }, effective)).toEqual(response)
  expect(currentAssignmentResponse({ ...song, assignmentResponse: response }, serviceWorshipTeam(draft, evening.id)?.id)).toBeNull()
})


it('locks the worship team when the ministry has a roster, even for editors and a stale saved choice', () => {
  const plan = { ...draft, rosterCoverage: [{ ministryId: 2, ministryKey: 'worship', name: 'Worship', state: 'rostered' as const,
    requested: false, duties: [], canRequest: false, canOpenRoster: true }] }
  const view = mount(ServiceWorshipTeam, { props: { plan, modelValue: evening.id, canEdit: true } })
  expect(view.find('select').exists()).toBe(false)
  expect(view.text()).toContain('Morning Worship')
  expect(view.text()).not.toContain('Evening Worship')
  expect(serviceWorshipTeam(plan, evening.id)?.id).toBe(morning.id)
})
