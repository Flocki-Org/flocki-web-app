import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import DateRangeFields from './DateRangeFields.vue'

it('gives each native input its own label and emits independent ISO start and end values', async () => {
  const view = mount(DateRangeFields, { props: { start: '2026-12-01', end: '2026-12-20' } })
  expect(view.get('fieldset legend').text()).toBe('Date range')
  const [from, to] = view.findAll<HTMLInputElement>('input[type="date"]')
  expect(view.findAll('label').map(label => [label.text(), label.attributes('for')])).toEqual([
    ['From', from.element.id], ['To', to.element.id],
  ])
  expect(from.element.id).not.toBe(to.element.id)
  expect(from.element.value).toBe('2026-12-01')
  expect(to.element.value).toBe('2026-12-20')
  await from.setValue('2026-12-08')
  await to.setValue('')
  expect(view.emitted('update:start')).toEqual([['2026-12-08']])
  expect(view.emitted('update:end')).toEqual([['']])
})
