import { mount, flushPromises } from '@vue/test-utils'
import { it, expect, vi } from 'vitest'
import InvitationAction from './InvitationAction.vue'
import { axios } from '@/axios'
vi.mock('@/axios', () => ({ axios: { post: vi.fn().mockResolvedValue({ data: { queued: true } }) } }))
it('retries just one failed invitation and hides the action once queued or answered', async () => {
  const view = mount(InvitationAction, {
    props: { ministry: 8, assignment: 16, person: 3, status: { delivery: 'failed' } },
  })
  expect(view.text()).toContain('Not delivered')
  await view.get('button').trigger('click')
  await flushPromises()
  expect(axios.post).toHaveBeenCalledWith('/ministry-rosters/8/assignments/16/remind/3')
  expect(view.text()).toContain('queued')
  expect(view.find('button').exists()).toBe(false)
  await view.setProps({ status: { response: 'accepted', delivery: 'answered' } })
  expect(view.text()).toBe('')
})
