import { flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'
import { beforeEach, expect, it, vi } from 'vitest'
import ActivityNotificationView from './ActivityNotificationView.vue'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), replace: vi.fn() }))
const route = reactive({ params: { receipt: 'receipt-123' } })
vi.mock('@/axios', () => ({ axios: api }))
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({ replace: api.replace }) }))

const path = '/notifications/activity/receipt-123'
beforeEach(() => {
  vi.resetAllMocks()
  route.params.receipt = 'receipt-123'
  api.replace.mockResolvedValue(undefined)
})

it('opens an available notification using its same-app path', async () => {
  api.get.mockResolvedValue({ data: { status:'available', path:'/people/42?tab=profile' } })
  const view = mount(ActivityNotificationView)
  expect(view.text()).toContain('Opening notification')
  await flushPromises()
  expect(api.get).toHaveBeenCalledWith(path)
  expect(api.replace).toHaveBeenCalledWith('/people/42?tab=profile')
  expect(api.post).not.toHaveBeenCalled()
  view.unmount()
})

it.each(['https://outside.invalid/item', '//outside.invalid/item', '/\\outside.invalid/item', '/%2foutside.invalid/item',
  '/\noutside.invalid/item', '/notifications/activity/another-receipt'])('does not navigate to an untrusted path: %s', async (unsafe) => {
  api.get.mockResolvedValue({ data: { status:'available',path:unsafe } })
  const view = mount(ActivityNotificationView)
  await flushPromises()
  expect(api.replace).not.toHaveBeenCalled()
  expect(view.text()).toContain('This notification is not available.')
  view.unmount()
})

it('hides private item details and asks for access only after the recipient clicks the button', async () => {
  api.get.mockResolvedValue({ data: { status:'access_required',requested:false,title:'Private item',path:'/people/42' } })
  api.post.mockResolvedValue({ data: { status:'requested' } })
  const view = mount(ActivityNotificationView)
  await flushPromises()
  expect(view.text()).toContain('You don’t have access to this item')
  expect(view.text()).not.toContain('Private item')
  expect(api.replace).not.toHaveBeenCalled()
  expect(api.post).not.toHaveBeenCalled()
  await view.get('button').trigger('click')
  await flushPromises()
  expect(api.post).toHaveBeenCalledWith(path+'/request')
  expect(view.get('[role="status"]').text()).toContain('Access requested')
  expect(view.find('button').exists()).toBe(false)
  view.unmount()
})

it('shows an existing access request without sending it again', async () => {
  api.get.mockResolvedValue({ data: { status:'access_required',requested:true } })
  const view = mount(ActivityNotificationView)
  await flushPromises()
  expect(view.get('[role="status"]').text()).toContain('Access requested')
  expect(view.find('button').exists()).toBe(false)
  expect(api.post).not.toHaveBeenCalled()
  view.unmount()
})

it('retries load and request failures; inaccessible receipts show a generic message', async () => {
  api.get.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({data:{status:'access_required',requested:false}})
  api.post.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce({response:{status:404}})
  const view = mount(ActivityNotificationView)
  await flushPromises()
  expect(view.text()).toContain('Could not open')
  await view.get('button').trigger('click')
  await flushPromises()
  await view.get('button').trigger('click')
  await flushPromises()
  expect(view.text()).toContain('Could not request access')
  await view.get('button').trigger('click')
  await flushPromises()
  expect(view.get('[role="alert"]').text()).toBe('This notification is not available.')
  expect(view.find('button').exists()).toBe(false)
  view.unmount()
})

it('ignores the response for a receipt the viewer already left', async () => {
  let older: ((value: object) => void) | undefined
  api.get.mockImplementationOnce(() => new Promise(resolve => { older = resolve }))
    .mockResolvedValueOnce({ data: { status:'access_required',requested:true } })
  const view = mount(ActivityNotificationView)
  route.params.receipt = 'new-receipt'
  await flushPromises()
  older?.({ data:{ status:'available',path:'/people/42' } })
  await flushPromises()
  expect(api.get).toHaveBeenLastCalledWith('/notifications/activity/new-receipt')
  expect(api.replace).not.toHaveBeenCalled()
  expect(view.get('[role="status"]').text()).toContain('Access requested')
  view.unmount()
})

it('does not interrupt navigation after the viewer leaves the receipt page', async () => {
  let finish: ((value: object) => void) | undefined
  api.get.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const view = mount(ActivityNotificationView)
  view.unmount()
  finish?.({ data:{ status:'available',path:'/people/42' } })
  await flushPromises()
  expect(api.replace).not.toHaveBeenCalled()
})
