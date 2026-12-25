import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import NotificationBell from './NotificationBell.vue'

const { get, post, push } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), push: vi.fn() }))
vi.mock('@/axios', () => ({ axios: { get, post } }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/accessSession', () => ({ accessIdentity: ref<{ user: { id: number } } | null>(null) }))
import { accessIdentity } from '@/accessSession'

const stubPopover = {
  Popover: { template: '<div><slot :open="false" /></div>' },
  PopoverButton: { template: '<button><slot /></button>' },
  PopoverPanel: { template: '<div><slot :close="noop" /></div>', methods: { noop() {} } },
}
const dataFor = (title: string, unreadCount: number) => ({
  data: { unreadCount, nextBefore: null, items: [{
    id: unreadCount || 4, title, section: 'Services', detail: null,
    path: '/services', createdAt: '2026-12-15T06:00:00Z', read: unreadCount === 0,
  }] },
})
afterEach(() => {
  accessIdentity.value = null
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

it('loads the new account immediately even if an explicit inbox request is still waiting for the previous account', async () => {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  let finishOld!: (response: ReturnType<typeof dataFor>) => void
  const old = new Promise<ReturnType<typeof dataFor>>(resolve => { finishOld = resolve })
  get.mockResolvedValueOnce(dataFor('Previous account', 1))
    .mockReturnValueOnce(old).mockResolvedValueOnce(dataFor('New account', 2))
  accessIdentity.value = { user: { id: 1 } } as NonNullable<typeof accessIdentity.value>
  const view = mount(NotificationBell, { global: { stubs: stubPopover } })
  try {
    await flushPromises()
    await view.get('button[aria-label="Notifications, 1 unread"]').trigger('click')
    accessIdentity.value = { user: { id: 2 } } as NonNullable<typeof accessIdentity.value>
    await flushPromises()
    expect(get).toHaveBeenCalledTimes(3)
    expect(view.text()).toContain('New account')
    expect(view.text()).not.toContain('Previous account')
    finishOld(dataFor('Late private result', 3))
    await flushPromises()
    expect(view.find('button[aria-label="Notifications, 2 unread"]').exists()).toBe(true)
    expect(view.text()).not.toContain('Late private result')
  } finally {
    finishOld(dataFor('Late private result', 3))
    view.unmount()
    await flushPromises()
  }
})

it('marks the notice read only after the server succeeds and keeps it available to retry after a failure', async () => {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  get.mockResolvedValue(dataFor('Next service', 1))
  post.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({})
  accessIdentity.value = { user: { id: 1 } } as NonNullable<typeof accessIdentity.value>
  const view = mount(NotificationBell, { global: { stubs: stubPopover } })
  try {
    await flushPromises()
    await view.get('[aria-label="Mark notification as read"]').trigger('click')
    await flushPromises()
    expect(view.get('[role="alert"]').text()).toContain('Try again')
    expect(view.find('button[aria-label="Notifications, 1 unread"]').exists()).toBe(true)
    await view.get('[aria-label="Mark notification as read"]').trigger('click')
    await flushPromises()
    expect(post).toHaveBeenLastCalledWith('/notifications/1/read')
    expect(view.find('[aria-label="Mark notification as read"]').exists()).toBe(false)
    expect(view.find('button[aria-label="Notifications"]').exists()).toBe(true)
  } finally { view.unmount() }
})

it('polls every five minutes in a visible tab without polling on a tab switch', async () => {
  vi.useFakeTimers()
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  get.mockResolvedValue(dataFor('Next service', 1))
  accessIdentity.value = { user: { id: 1 } } as NonNullable<typeof accessIdentity.value>
  const view = mount(NotificationBell, { global: { stubs: stubPopover } })
  try {
    await flushPromises()
    expect(get).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(299_999)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(get).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(get).toHaveBeenCalledTimes(2)

    hidden.mockReturnValue(true)
    await vi.advanceTimersByTimeAsync(300_000)
    expect(get).toHaveBeenCalledTimes(2)

    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(get).toHaveBeenCalledTimes(2)
    await view.get('button[aria-label="Notifications, 1 unread"]').trigger('click')
    expect(get).toHaveBeenCalledTimes(3)
  } finally {
    view.unmount()
    vi.useRealTimers()
  }
})

it('preserves multi-line activity details inside the inbox without requiring navigation', async () => {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  const response = dataFor('Sermon created', 1)
  get.mockResolvedValue({ data: { ...response.data, items: [{
    ...response.data.items[0], detail: 'Title: Grace and truth\nPassage: John 1:14\nPreacher: David',
  }] } })
  accessIdentity.value = { user: { id: 1 } } as NonNullable<typeof accessIdentity.value>
  const view = mount(NotificationBell, { global: { stubs: stubPopover } })
  try {
    await flushPromises()
    const detail = view.get('.whitespace-pre-line')
    expect(detail.element.textContent).toBe('Title: Grace and truth\nPassage: John 1:14\nPreacher: David')
    expect(push).not.toHaveBeenCalled()
  } finally { view.unmount() }
})
