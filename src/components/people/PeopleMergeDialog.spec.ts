import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import PeopleMergeDialog from './PeopleMergeDialog.vue'

const candidates = [
  { id: 20, firstName: 'Angie', lastName: 'Jones' },
  { id: 21, firstName: 'Angela', lastName: 'Jones' },
]
const preview = {
  token: 'a'.repeat(64),
  survivorId: 21,
  archivedId: 20,
  fields: [
    { name: 'first_name', survivor: 'Angela', archived: 'Angie', conflict: true, value: null },
    { name: 'last_name', survivor: 'Jones', archived: 'Jones', conflict: false, value: 'Jones' },
    { name: 'occupation', survivor: 'Nurse', archived: '', conflict: false, value: 'Nurse' },
    { name: 'title', survivor: null, archived: '', conflict: false, value: null },
  ],
  customFields: [
    { fieldId: 7, name: 'Campus', survivor: 'South', archived: 'North', conflict: true, value: null },
  ],
  emails: [
    { id: 5, email: 'angela@example.org', isPrimary: true },
    { id: 6, email: 'angie@example.org', isPrimary: false },
  ],
  phones: [],
  addresses: [],
  photos: [],
  socialLinks: [],
  categories: [],
  serviceTypes: [],
  choicesRequired: ['first_name', '7'],
  effects: [],
  blockers: [],
}
const dialogStub = defineComponent({
  props: ['show'],
  template: '<section v-if="show"><slot /><slot name="controls" /></section>',
})
function setup(post: ReturnType<typeof vi.fn>) {
  return mount(PeopleMergeDialog, {
    props: { show: true, people: candidates },
    global: { provide: { axios: { post } }, stubs: { Dialog: dialogStub, CachedImage: true } },
  })
}

describe('merge duplicate People profiles', () => {
  it('loads a comparison after the survivor is chosen and submits contract choices', async () => {
    const post = vi.fn().mockResolvedValueOnce({ data: preview }).mockResolvedValueOnce({ data: { personId: 21, archivedPersonId: 20 } })
    const wrapper = setup(post)
    await flushPromises()
    expect(post).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Angie Jones')
    expect(wrapper.text()).toContain('Angela Jones')
    const button = (label: string) => wrapper.findAll('button').find((b) => b.text() === label)!
    expect(button('Merge profiles').attributes('disabled')).toBeDefined()
    await wrapper.get('input[value="21"]').setValue()
    await flushPromises()
    expect(post).toHaveBeenNthCalledWith(1, '/people/merge/preview', { survivorId: 21, archivedId: 20 })
    expect(wrapper.text()).toContain('Choose a value')
    expect(wrapper.text()).toContain('Nurse')
    expect(wrapper.text()).toContain('Title')
    expect(wrapper.findAll('div').filter((node) => node.text() === 'Choose a value')).toHaveLength(2)
    expect(wrapper.text()).toContain('Angela Jones stays active')
    expect(wrapper.text()).toContain('Angie Jones will be archived')
    await wrapper.findAll('button').find((b) => b.text() === 'Angie')!.trigger('click')
    await wrapper.findAll('button').find((b) => b.text() === 'South')!.trigger('click')
    await wrapper.findAll('input[type="checkbox"]').at(-1)!.setValue(true)
    expect(button('Merge profiles').attributes('disabled')).toBeUndefined()
    await button('Merge profiles').trigger('click')
    await flushPromises()
    expect(post).toHaveBeenNthCalledWith(2, '/people/merge', expect.objectContaining({
      survivorId: 21,
      archivedId: 20,
      token: 'a'.repeat(64),
      choices: expect.objectContaining({
        fields: expect.objectContaining({ first_name: 'archived' }),
        customFields: expect.objectContaining({ 7: 'survivor' }),
        primaryEmailId: 5,
      }),
    }))
    expect(wrapper.emitted('merged')).toEqual([[21]])
  })

  it('cannot confirm a blocked merge', async () => {
    const post = vi.fn().mockResolvedValue({ data: { ...preview, blockers: ['Has an account.'] } })
    const wrapper = setup(post)
    await wrapper.get('input[value="21"]').setValue()
    await flushPromises()
    expect(wrapper.text()).toContain('These profiles cannot be merged yet')
    expect(wrapper.text()).toContain('Has an account.')
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
    expect(wrapper.findAll('button').find((b) => b.text() === 'Merge profiles')!.attributes('disabled')).toBeDefined()
  })
})
