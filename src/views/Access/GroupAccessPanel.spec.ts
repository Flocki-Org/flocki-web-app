// @vitest-environment jsdom
import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import GroupAccessPanel from './GroupAccessPanel.vue'
const { put } = vi.hoisted(()=>({put:vi.fn().mockResolvedValue({data:{roleIds:[2]}})}))
vi.mock('@/axios',()=>({axios:{put,get:async(url:string)=>({data:url.endsWith('group-roles')
  ? [{id:4,name:'Elders',status:'active',roleIds:[]}]
  : [{id:1,key:'superadmin',name:'Superadmin'},{id:2,key:'elder',name:'Elder'}]})}}))
it('assigns an eligible access role to the group only',async()=>{
  const view=mount(GroupAccessPanel)
  await flushPromises()
  await view.get('select').setValue('4')
  expect(view.findAll('input')).toHaveLength(1)
  await view.get('input').setValue(true)
  const confirm=vi.spyOn(window,'confirm').mockReturnValue(true)
  await view.get('form').trigger('submit')
  await flushPromises()
  confirm.mockRestore()
  expect(put).toHaveBeenCalledWith('/access/group-roles/4',{roleIds:[2]})
  expect(view.get('[role=status]').text()).toContain('saved')
})
