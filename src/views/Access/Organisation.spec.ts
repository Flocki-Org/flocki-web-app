import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { accessApi } from '@/api/access'
import PersonAccessPanel from './PersonAccessPanel.vue'

vi.mock('@/accessSession', () => ({ hasPermission: () => false }))
vi.mock('@/axios', () => ({ axios: {} }))

async function panel(roles: string[], member: boolean) {
  const bundles = roles.map((key, id) => ({ id, key, name: 'Access ' + key, description: '', system: true, grants: [] }))
  vi.spyOn(accessApi,'roles').mockResolvedValue(bundles)
  vi.spyOn(accessApi,'permissions').mockResolvedValue([])
  vi.spyOn(accessApi,'person').mockResolvedValue({
    personId: 3, roles: bundles, roleIds: bundles.map(r => r.id), effectivePermissions: [],
    responsibilities: member ? [{ identityLabel:'Elder', ministryKey:'eldership', ministry:'Renamed council', departmentId:1,
      groupName:'North', groupId:2, position:'member' }] : [],
  })
  const wrapper = mount(PersonAccessPanel, { props: { initialPerson: {id:3,firstName:'Pat',lastName:'Lee'} },
    global:{ stubs:{ RouterLink:true } } })
  await flushPromises()
  return wrapper
}

it.each(['elder','superadmin'])('does not infer church responsibilities from %s access', async key => {
  const wrapper = await panel([key],false)
  expect(wrapper.text()).toContain('No active ministry appointments or memberships')
  expect(wrapper.text()).toContain('Access ' + key)
})
it('lists a renamed ministry and group for a person without a login or security roles',async () => {
  const wrapper = await panel([],true)
  expect(wrapper.text()).toContain('Renamed council / North · Elder')
  expect(wrapper.text()).not.toContain('Access elder')
})
