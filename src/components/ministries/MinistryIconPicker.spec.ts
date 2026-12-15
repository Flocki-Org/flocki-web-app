import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import MinistryIconPicker from './MinistryIconPicker.vue'
import { ministryIcons } from '@/utils/ministryIcons'

it('offers a searchable named library and allows going back to the default', async () => {
  const picker = mount(MinistryIconPicker, { props: { modelValue: null } })
  await picker.get('button[aria-expanded]').trigger('click')
  expect(picker.findAll('[role=group] button')).toHaveLength(ministryIcons.length + 1)
  const search = picker.get('input[aria-label="Search ministry icons"]')
  await search.setValue('scripture')
  expect(picker.findAll('[role=group] button').map(button => button.text())).toEqual(['Open book', 'Bible'])
  await picker.findAll('[role=group] button')[0].trigger('click')
  expect(picker.emitted('update:modelValue')).toEqual([['book-open']])
  await picker.setProps({ modelValue: 'book-open' })
  expect(picker.findAll('[role=group] button')[0].attributes('aria-pressed')).toBe('true')
  await search.setValue('matches nothing')
  expect(picker.get('[role=status]').text()).toBe('No matching icons.')
  await search.setValue('')
  await picker.get('[role=group] button').trigger('click')
  expect(picker.emitted('update:modelValue')?.at(-1)).toEqual([null])
  picker.unmount()
})
