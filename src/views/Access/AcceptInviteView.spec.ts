import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import AcceptInviteView from './AcceptInviteView.vue'
import { accessApi } from '@/api/access'
afterEach(() => { vi.restoreAllMocks(); history.replaceState(null, '', '/') })
it('removes the password-reset link fragment, never redeems mismatched passwords, and allows retrying a failed link redemption', async () => {
  history.replaceState(null, '', '/accept-invite?from=settings#token=opaque-test-token&mode=reset')
  const redeem = vi.spyOn(accessApi, 'redeem').mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce(undefined as never)
  const view = mount(AcceptInviteView, { global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } } })
  expect(window.location.hash).toBe('')
  expect(window.location.search).toBe('?from=settings')
  expect(view.get('h1').text()).toContain('Choose a new password')
  const [password, confirmation] = view.findAll('input')
  await password.setValue('a correct phrase')
  await confirmation.setValue('another phrase')
  await view.get('form').trigger('submit')
  expect(redeem).not.toHaveBeenCalled()
  expect(view.get('[role=alert]').text()).toContain('don’t match')
  await confirmation.setValue('a correct phrase')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(view.get('[role=alert]').text()).toContain('could not be used')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(redeem).toHaveBeenLastCalledWith('opaque-test-token', 'a correct phrase')
  expect(view.get('h1').text()).toContain('ready to sign in')
  expect(view.find('input').exists()).toBe(false)
})
