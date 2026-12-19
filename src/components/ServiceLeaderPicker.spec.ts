import { mount, flushPromises, RouterLinkStub } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import ServiceLeaderPicker from './ServiceLeaderPicker.vue'
import type { Plan } from '@/api/events'
const { read, assign, reload } = vi.hoisted(() => ({ read: vi.fn(), assign: vi.fn(), reload: vi.fn() }))
vi.mock('@/api/ministryRosters', () => ({ ministryRosters: { read, assign }, rosterError: () => 'Error' }))
vi.mock('@/api/events', () => ({ eventsApi: { plan: reload } }))
vi.mock('@/accessSession', () => ({ accessIdentity: { value: { rosterMinistryIds: [3] } }, hasPermission: () => false }))
const render = (options: Partial<Plan>) => mount(ServiceLeaderPicker, { props: {
  seriesId: '2', date: '2027-01-10', plan: { occurrence: { date: '2027-01-10', status: 'scheduled' },
    leadingMinistryId: 3, leadingRoster: true, leaderSlotId: 7, leaderRevision: 4,
    ...options } as Plan,
}, global: { stubs: { RouterLink: RouterLinkStub, Button: true } } })
it('shows a decline without requesting candidates or offering a roster outside the user’s scope', async () => {
  const view = render({ leadingMinistryId: 9, leaderReply: 'declined' })
  expect(view.text()).toContain('Needs replacement')
  expect(view.find('select').exists()).toBe(false)
  expect(view.findComponent(RouterLinkStub).exists()).toBe(false)
  expect(read).not.toHaveBeenCalled()
})
it('publishes an explicit change against the reviewed slot and refreshes the plan', async () => {
  read.mockResolvedValue({members: [{id: 8, name: 'Alex'}]})
  reload.mockResolvedValue({serviceLeader: {id: 8, name: 'Alex'}})
  const view = render({canAssignLeader: true})
  await flushPromises()
  expect(view.getComponent(RouterLinkStub).props('to')).toMatchObject({params:{id:3},query:{start:'2027-01-10'}})
  await view.get('select').setValue('8')
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(assign).toHaveBeenCalledWith('2','2027-01-10',8,7,4)
  expect(view.emitted('updated')?.[0]?.[0]).toMatchObject({serviceLeader: {id:8}})
  confirm.mockRestore()
})
