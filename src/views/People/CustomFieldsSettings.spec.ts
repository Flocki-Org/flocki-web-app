import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import CustomFieldsSettings from './CustomFieldsSettings.vue'
import { emptyField, emptyTab } from '@/components/people/customFields'
it('creates a restricted tab with explicit role access', async () => {
  const get = vi.fn(async (path: string) => ({data: path === '/access/roles' ? [{id:4,name:'Church office',key:'office'}] : []}))
  const post = vi.fn().mockResolvedValue({data: {id:1}})
  const wrapper = mount(CustomFieldsSettings,{global:{provide:{axios:{get,post}}}})
  await flushPromises()
  await wrapper.get('.app-page-header button').trigger('click')
  await wrapper.get('input[placeholder="e.g. Training & compliance"]').setValue('Welcome')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(post).toHaveBeenCalledWith('/custom-fields/tabs',expect.objectContaining({name:'Welcome',sensitive:true,readerRoleIds:[],editorRoleIds:[]}))
})
it('keeps existing choices stable and offers a separate field edit', async () => {
  const get = vi.fn(async (path:string) => ({data: path === '/custom-fields/tabs'
    ? [{...emptyTab(),id:1,name:'Training'}] : path === '/custom-fields'
    ? [{...emptyField(1),id:2,name:'Training level',fieldType:'single_select',options:[{value:'a',label:'Level A',active:true,displayOrder:0}]}] : []}))
  const put = vi.fn().mockResolvedValue({data:{id:2,tabId:1}})
  const wrapper = mount(CustomFieldsSettings,{global:{provide:{axios:{get,put}}}})
  await flushPromises()
  await wrapper.findAll('button').find(b=>b.text().includes('Training level'))!.trigger('click')
  expect(wrapper.get('select').attributes('disabled')).toBeDefined()
  await wrapper.get('input[aria-label="Choice label"]').setValue('Introductory')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(put).toHaveBeenCalledWith('/custom-fields/2', expect.objectContaining({options:[expect.objectContaining({value:'a',label:'Introductory'})]}))
})

it('uses full-size secondary actions for tab settings, cancel and adding choices', async () => {
  const get = vi.fn(async (path: string) => ({data: path === '/custom-fields/tabs'
    ? [{...emptyTab(),id:1,name:'Training'}] : path === '/custom-fields'
    ? [{...emptyField(1),id:2,name:'Training level',fieldType:'single_select',options:[]}] : []}))
  const view = mount(CustomFieldsSettings,{global:{provide:{axios:{get}}}})
  await flushPromises()
  const findButton = (label: string) => view.findAll('button').find(b=>b.text()===label)!
  expect(findButton('Tab settings').classes()).toContain('app-action-secondary')
  expect(findButton('+ Add field').classes()).toContain('app-action-primary')
  await findButton('Tab settings').trigger('click')
  expect(findButton('Cancel').classes()).toContain('app-action-secondary')
  expect(findButton('Save tab').classes()).toContain('app-action-primary')
  await findButton('Cancel').trigger('click')
  await view.findAll('button').find(b=>b.text().includes('Training level'))!.trigger('click')
  expect(findButton('Add').classes()).toContain('app-action-secondary')
  expect(findButton('Cancel').classes()).toContain('app-action-secondary')
  expect(findButton('Save field').classes()).toContain('app-action-primary')
  expect(view.find('.app-toolbar-btn').exists()).toBe(false)
})
