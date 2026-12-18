import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import EmailUnsubscribe from './EmailUnsubscribe.vue'

const post = vi.hoisted(() => vi.fn())
vi.mock('@/axios', () => ({axios: {post}}))

it('requires confirmation before opting out and removes the token after success', async () => {
  window.history.replaceState(null, '', '/unsubscribe#private-token')
  post.mockResolvedValueOnce({data:[{key:'mute:services',label:'Services'}]})
  const view = mount(EmailUnsubscribe)
  await flushPromises()
  expect(post).toHaveBeenCalledTimes(1)
  expect(post).toHaveBeenCalledWith('/notification-rules/email-options', {token:'private-token'})
  expect(view.get('button').attributes('disabled')).toBeDefined()
  await view.get('input').setValue(true)
  await view.get('button').trigger('click')
  await flushPromises()
  expect(post).toHaveBeenCalledWith('/notification-rules/email-unsubscribe', {token:'private-token',choices:['mute:services']})
  expect(view.text()).toContain('You’re unsubscribed')
  expect(window.location.hash).toBe('')
})
