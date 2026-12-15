import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import RecurrenceEditor from './RecurrenceEditor.vue'
it('switches between date and week-based monthly patterns without losing the end date or interval', async () => {
  const monthly = { frequency: 'monthly' as const, weekdays: [], positions: [], interval: 2, until: '2027-06-30' }
  const view = mount(RecurrenceEditor, { props: { startDate: '2026-12-20', modelValue: monthly } })
  const button = (name: string) => view.findAll('button').find(b => b.text() === name)!
  await button('On the nth weekday').trigger('click')
  expect(view.emitted('update:modelValue')?.at(-1)).toEqual([{ ...monthly, weekdays: ['SU'], positions: [3] }])
  await view.setProps({ modelValue: { ...monthly, weekdays: ['SU'], positions: [3] } })
  await button('On this date').trigger('click')
  expect(view.emitted('update:modelValue')?.at(-1)).toEqual([monthly])
  await view.get('#event-repeat').setValue('once')
  expect(view.emitted('update:modelValue')?.at(-1)).toEqual([null])
})
