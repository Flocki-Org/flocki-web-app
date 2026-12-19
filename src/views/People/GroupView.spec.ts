import { flushPromises, shallowMount, RouterLinkStub } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import GroupView from './GroupView.vue'

vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: '9' } }), useRouter: () => ({}) }))
vi.mock('@/accessSession', () => ({ accessIdentity: { value: {} }, hasPermission: () => true }))
vi.mock('@/api/events', () => ({ eventsApi: { seriesList: async () => [] } }))
vi.mock('@/axios', () => ({ axios: {} }))

async function view(linked: boolean) {
  const group = {
    id: 9, name: 'North', status: 'active', linked,
    ministry: linked ? { id: 4, name: 'Sunday' } : null,
    coordinators: linked ? ['Pat Lee'] : [],
    members: [{ person: { id: 7, firstName: 'Abby', lastName: 'Kay', address: 'Secret street' } }],
  }
  const get = vi.fn(async (url: string) => ({ data: url === '/groups/9' ? group : [] }))
  const put = vi.fn(async () => ({}))
  const wrapper = shallowMount(GroupView, { global: {
    provide: { axios: { get, put } }, stubs: { RouterLink: RouterLinkStub }, renderStubDefaultSlot: true,
  } })
  await flushPromises()
  return { wrapper, put }
}

it('delegates linked group appointments to the ministry and omits member addresses', async () => {
  const { wrapper } = await view(true)
  expect(wrapper.text()).toContain('Ministry coordinators · Pat Lee')
  expect(wrapper.text()).toContain('View ministry leadership')
  expect(wrapper.text()).not.toMatch(/Make group leader|Group administrator|Assistant leader|Secret street/i)
  expect(wrapper.findAll('button').some(button => button.text() === 'Address')).toBe(false)
})

it('allows a standalone group leader appointment without an administrator or role menu', async () => {
  const { wrapper, put } = await view(false)
  expect(wrapper.text()).not.toMatch(/View ministry leadership|Group administrator|Assistant leader/i)
  await wrapper.findAll('button').find(button => button.text() === 'Make group leader')!.trigger('click')
  expect(put).toHaveBeenCalledWith('/groups/9/members/7', { roleName: 'Leader' })
})
