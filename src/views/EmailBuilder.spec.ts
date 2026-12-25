import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import EmailBuilder from './EmailBuilder.vue'
vi.mock('@/axios', () => ({ axios: {} }))

it('previews the automatic activity details and avoids duplicating the explicit variable', async () => {
  const view = mount(EmailBuilder, { props: { templates: [], variables: ['event.label', 'event.date', 'recipient.firstName', 'event.details'] } })
  await view.get('button').trigger('click')
  expect(view.text()).toContain('Activity details')
  expect(view.text()).toContain('Passage: John 1:14')
  await view.get('textarea[aria-label="Block 1"]').setValue('{{event.details}}')
  expect(view.text()).not.toContain('Activity details')
  expect(view.text()).toContain('Passage: John 1:14')
  view.unmount()
})
