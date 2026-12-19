import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import LeadershipPanel from './LeadershipPanel.vue'

vi.mock('@/axios', () => ({ axios: {} }))
vi.mock('@/accessSession', () => ({ refreshAccessIdentity: vi.fn(async () => {}) }))
it('appoints from current members of the chosen group only and respects scope', async () => {
  const get = vi.fn(async () => ({data:{groupLeaders:true,groups:[
    {id:7,name:'A',canAssign:true,members:[{id:12,name:'Existing leader',leader:true},{id:13,name:'Another member'}]},
    {id:8,name:'B',canAssign:false,members:[{id:14,name:'Other person'}]},
  ]}}))
  const put=vi.fn(async()=>({}))
  const wrapper=mount(LeadershipPanel,{props:{ministryId:3},global:{provide:{axios:{get,put}}}})
  await flushPromises()
  expect(get).toHaveBeenCalledWith('/access/leadership/3')
  expect(wrapper.findAll('select')).toHaveLength(1)
  expect(wrapper.get('select').text()).not.toContain('Existing leader')
  expect(wrapper.get('select').text()).not.toContain('Other person')
  const confirm=vi.spyOn(window,'confirm').mockReturnValue(true)
  await wrapper.get('select').setValue('13')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(put).toHaveBeenCalledWith('/groups/7/members/13',{roleName:'Leader'})
  await wrapper.get('article button').trigger('click')
  expect(put).toHaveBeenCalledWith('/groups/7/members/12',{roleName:'Member'})
  confirm.mockRestore()
})
