import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { draftPayload, emptyDraft, type EventDraft } from '@/api/events'
import EventForm from './EventForm.vue'

it('requires public visibility for immediate display and clears it when hidden', async () => {
  const view = mount(EventForm, {
    props: {
      modelValue: emptyDraft('2027-01-01'),
      mode: 'create' as const,
      'onUpdate:modelValue': (draft: EventDraft) => view.setProps({ modelValue: draft }),
    },
    global: {
      provide: { axios: { get: vi.fn().mockResolvedValue({ data: [] }) } },
      stubs: { DatePickerField: true, RecurrenceEditor: true },
    },
  })
  await flushPromises()
  const [visible, immediate] = view.findAll('fieldset')[0].findAll('input')
  expect(immediate.attributes('disabled')).toBeDefined()
  await visible.setValue(true)
  await immediate.setValue(true)
  await view.get('#website-details').setValue('Welcome')
  expect(draftPayload(view.props('modelValue'))).toMatchObject({
    websitePublic: true, websiteImmediate: true, websiteDetails: 'Welcome',
  })
  await visible.setValue(false)
  expect(immediate.attributes('disabled')).toBeDefined()
  expect(view.props('modelValue').websiteImmediate).toBe(false)
})
