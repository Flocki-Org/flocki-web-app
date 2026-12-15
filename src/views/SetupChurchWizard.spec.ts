import { afterEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import SetupChurchWizard from './SetupChurchWizard.vue'
const post = vi.hoisted(() => vi.fn())
vi.mock('axios', () => ({ default: { post } }))
afterEach(() => { post.mockReset(); vi.useRealTimers() })
it('keeps the form and church details available after a failed save so the user can retry', async () => {
  vi.useFakeTimers()
  post.mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce({ status: 201 })
  const push = vi.fn()
  const view = mount(SetupChurchWizard, { global: { mocks: { $router: { push } } } })
  await view.get('#name').setValue('Community Church')
  await view.get('form').trigger('submit')
  await flushPromises()
  await vi.advanceTimersByTimeAsync(3500)
  expect(push).not.toHaveBeenCalled()
  expect(view.text()).toContain('An error occurred while creating the church.')
  expect((view.get('#name').element as HTMLInputElement).value).toBe('Community Church')
  await view.get('form').trigger('submit')
  await flushPromises()
  await vi.advanceTimersByTimeAsync(1000)
  expect(post).toHaveBeenLastCalledWith('/church', expect.objectContaining({ name: 'Community Church', logo_image_id: null, email: null, website: null }))
  expect(push).toHaveBeenCalledWith({ name: 'dashboard' })
})
