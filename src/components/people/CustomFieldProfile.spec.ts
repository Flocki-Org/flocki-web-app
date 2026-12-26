import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import CustomFieldProfile from './CustomFieldProfile.vue'
import { emptyField } from './customFields'
const section = {
  id: 1, name: 'Serving preferences', displayOrder: 0,
  fields: [
    { ...emptyField(1), id: 9, name: 'Available Sundays', fieldType: 'boolean', value: false, canEdit: true },
    { ...emptyField(1), id: 10, name: 'Training status', value: 'Completed', canEdit: false },
  ],
}
describe('Custom profile details', () => {
  it('shows read-only answers and sends only changed authorized fields', async () => {
    const get = vi.fn().mockResolvedValue({data: {sections: [section], revision: 'original'}})
    const patch = vi.fn().mockResolvedValue({data: {sections: [section], revision: 'new'}})
    const wrapper = mount(CustomFieldProfile, { props: {personId: 42}, global: {provide: {axios: {get, patch}}} })
    await flushPromises()
    expect(get).toHaveBeenCalledWith('/people/42/custom-fields/profile')
    expect(wrapper.text()).toContain('No')
    expect(wrapper.text()).toContain('Completed')
    expect(wrapper.find('select').exists()).toBe(false)
    expect(wrapper.get('header button').classes()).toContain('app-action-secondary')
    await wrapper.get('header button').trigger('click')
    expect(wrapper.get('form button[type=button]').classes()).toContain('app-action-secondary')
    expect(wrapper.get('form button[type=submit]').classes()).toContain('app-action-primary')
    expect(wrapper.get('form button[type=submit]').attributes('disabled')).toBeDefined()
    await wrapper.get('select').setValue('true')
    expect(wrapper.find('input').exists()).toBe(false)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(patch).toHaveBeenCalledWith('/people/42/custom-fields/profile', {revision: 'original', changes: [{fieldId:9, value:true}]})
    expect(wrapper.find('select').exists()).toBe(false)
  })
  it('uses own identity endpoint and hides an empty profile', async () => {
    const get = vi.fn().mockResolvedValue({data: {sections: [], revision: 'empty'}})
    const wrapper = mount(CustomFieldProfile, {props: {own:true}, global:{provide:{axios:{get}}}})
    await flushPromises()
    expect(get).toHaveBeenCalledWith('/auth/me/custom-fields')
    expect(wrapper.find('section').exists()).toBe(false)
  })
})

it('keeps unsaved answers in place and supports the main tab, custom tabs and keyboard navigation for own profiles', async () => {
  const get = vi.fn().mockResolvedValue({data:{sections:[section,{...section,id:null,name:'Other details',fields:[{...section.fields[1],id:11}]}],revision:'original'}})
  const wrapper = mount(CustomFieldProfile,{props:{own:true,pageTabs:true},slots:{default:'<p>Account information</p>'},global:{provide:{axios:{get}}}})
  await flushPromises()
  const tabs = wrapper.get('[role="tablist"]')
  expect(tabs.findAll('[role="tab"]').map(t=>t.text())).toEqual(['Profile','Serving preferences','Other details'])
  expect(wrapper.get('[id$="-main-panel"]').text()).toContain('Account information')
  await tabs.findAll('[role="tab"]')[0]!.trigger('keydown',{key:'ArrowRight'})
  expect(tabs.findAll('[role="tab"]')[1]!.attributes('aria-selected')).toBe('true')
  await wrapper.get('header button').trigger('click')
  await wrapper.get('select').setValue('true')
  expect(tabs.findAll('[role="tab"]').every(tab=>tab.attributes('disabled')!==undefined)).toBe(true)
  expect(wrapper.get('select').element.value).toBe('true')
  await wrapper.get('form button[type=button]').trigger('click')
  await tabs.findAll('[role="tab"]')[2]!.trigger('click')
  expect(wrapper.get('[id$="-custom-panel"]').text()).toContain('Other details')
  await tabs.findAll('[role="tab"]')[0]!.trigger('click')
  expect(wrapper.get('[id$="-main-panel"]').attributes('style')).not.toContain('display: none')
  expect(get).toHaveBeenCalledTimes(1)
  wrapper.unmount()
})
