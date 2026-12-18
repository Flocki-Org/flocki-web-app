import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import EmailUnsubscribe from './EmailUnsubscribe.vue'

const post = vi.hoisted(() => vi.fn())
vi.mock('@/axios', () => ({axios: {post}}))

it('requires confirmation before opting out and removes the token after success', async () => {
  window.history.replaceState(null, '', '/unsubscribe#private-token')
  const view = mount(EmailUnsubscribe)
  expect(post).not.toHaveBeenCalled()
  await view.get('button').trigger('click')
  await flushPromises()
  expect(post).toHaveBeenCalledWith('/notification-rules/email-unsubscribe', {token:'private-token'})
  expect(view.text()).toContain('You’re unsubscribed')
  expect(window.location.hash).toBe('')
})
