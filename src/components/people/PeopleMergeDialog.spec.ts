import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import PeopleMergeDialog from './PeopleMergeDialog.vue'

const candidates = [
  { id: 20, firstName: 'Angie', lastName: 'Jones' },
  { id: 21, firstName: 'Angela', lastName: 'Jones' },
]
const dialogStub = defineComponent({
  props: ['show'],
  template: '<section v-if="show"><slot /><slot name="controls" /></section>',
})
function setup(post: ReturnType<typeof vi.fn>) {
  return mount(PeopleMergeDialog, {
    props: { show: true, people: candidates },
    global: { provide: { axios: { post } }, stubs: { Dialog: dialogStub } },
  })
}

describe('review duplicate People profiles', () => {
  it('requires an intentional keeper and confirmation and submits exactly the reviewed pair', async () => {
    const post = vi.fn().mockResolvedValueOnce({ data: {
      token: 'review-token', copyFields: ['middle_name'],
      conflicts: { firstName: { keep: 'Angela', archive: 'Angie' } }, blockers: [],
      effects: [{ label: 'relationships', move: 1, leaveOnArchived: 0 }],
    } }).mockResolvedValueOnce({})
    const wrapper = setup(post)
    const button = (label: string) => wrapper.findAll('button').find((b) => b.text() === label)!
    expect(button('Review merge').attributes('disabled')).toBeDefined()
    await wrapper.get('input[value="21"]').setValue()
    await button('Review merge').trigger('click')
    await flushPromises()
    expect(post).toHaveBeenNthCalledWith(1, '/people/merge/preview', { primaryId: 21, duplicateId: 20 })
    expect(wrapper.text()).toContain('Keep: Angela')
    expect(wrapper.text()).toContain('Archive: Angie')
    expect(button('Merge profiles').attributes('disabled')).toBeDefined()
    await wrapper.get('input[type="checkbox"]').setValue(true)
    await button('Merge profiles').trigger('click')
    await flushPromises()
    expect(post).toHaveBeenNthCalledWith(2, '/people/merge', { primaryId: 21, duplicateId: 20, token: 'review-token' })
    expect(wrapper.emitted('merged')).toEqual([[21]])
  })

  it('cannot confirm a blocked merge', async () => {
    const post = vi.fn().mockResolvedValue({ data: {
      token: 'review-token', copyFields: [], conflicts: {}, effects: [], blockers: ['Has an account.'],
    } })
    const wrapper = setup(post)
    await wrapper.get('input[value="20"]').setValue()
    await wrapper.findAll('button').find((b) => b.text() === 'Review merge')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Has an account.')
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
    expect(wrapper.findAll('button').some((b) => b.text() === 'Merge profiles')).toBe(false)
    expect(post).toHaveBeenCalledTimes(1)
  })
})
