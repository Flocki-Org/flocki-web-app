import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import Attendance from './Attendance.vue'

const api = vi.hoisted(() => ({get: vi.fn(), put: vi.fn()}))
vi.mock('@/axios', () => ({axios: api}))

it('completes a register with exceptions, retains the note and opens individual history', async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  const meeting = {key:'12:2026-12-02',title:'Test study',date:'2026-12-02',groupId:1,groupName:'North',
    members:[{id:1,name:'One'},{id:2,name:'Two'},{id:3,name:'Three'}],helpers:[],mode:'group',manage:true,version:0}
  api.get.mockResolvedValueOnce({data:[meeting]}).mockResolvedValue({data:meeting})
  api.put.mockImplementation((_url, body) => Promise.resolve({data:{...meeting, published:body.register,version:1}}))
  const router = createRouter({history:createMemoryHistory(),routes:[{path:'/attendance',component:Attendance}]})
  await router.push('/attendance')
  const view = mount(RouterView,{global:{plugins:[router]},attachTo:document.body})
  const scroll = vi.spyOn(window,'scrollTo').mockImplementation(()=>{})
  await flushPromises()
  async function click(label:string){
    const button=view.findAll('button').find(b=>b.text().includes(label))
    expect(button,label).toBeDefined()
    await button!.trigger('click')
    await flushPromises()
  }
  await click('Take attendance')
  await view.get('[aria-label="One, Apologies"]').trigger('click')
  await view.get('[aria-label="Two, Absent"]').trigger('click')
  await click('Mark remaining')
  await view.get('textarea').setValue('Venue changed')
  await click('Review')
  await click('Complete attendance')
  expect(api.put).toHaveBeenCalledWith('/attendance/12/2026-12-02',expect.objectContaining({
    memberIds:[1,2,3], action:'complete',register:expect.objectContaining({marks:[3,2,1],note:'Venue changed'})
  }))
  await click('← Attendance')
  await click('People')
  await click('One')
  expect(view.get('dialog').text()).toContain('Apologies')
  view.unmount()
  scroll.mockRestore()
})
