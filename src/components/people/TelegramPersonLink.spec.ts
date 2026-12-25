import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import TelegramPersonLink from './TelegramPersonLink.vue'

const api = vi.hoisted(() => ({
  person: vi.fn(), invite: vi.fn(), approve: vi.fn(), confirm: vi.fn(), revoke: vi.fn(),
}))
vi.mock('@/api/telegram', async () => {
  const actual = await vi.importActual<typeof import('@/api/telegram')>('@/api/telegram')
  return { ...actual, telegramApi: api }
})

const unlinked = {
  personId: 12, linked: false, state: 'unlinked', telegramUserId: null, username: null,
  notify: false, approvalMethod: null, approvedAt: null,
}

beforeEach(() => {
  vi.resetAllMocks()
  api.person.mockResolvedValue(unlinked)
})

it('creates an invite for a manager and shows the one-time deep link', async () => {
  api.invite.mockResolvedValue({ personId: 12, deepLink: 'https://t.me/citychurch_bot?start=abc', expiresAt: '2026-12-25T11:30:00' })
  api.person.mockResolvedValueOnce(unlinked).mockResolvedValue({ ...unlinked, state: 'pending' })
  const view = mount(TelegramPersonLink, { props: { personId: 12, canManage: true } })
  await flushPromises()
  expect(view.text()).toContain('A missing Telegram link is normal')
  await view.findAll('button').find(button => button.text() === 'Create invite link')!.trigger('click')
  await flushPromises()
  expect(api.invite).toHaveBeenCalledWith(12)
  expect(view.text()).toContain('https://t.me/citychurch_bot?start=abc')
  view.unmount()
})

it('lets the signed-in person confirm a pending link and hides approve without manage access', async () => {
  api.person.mockResolvedValue({ ...unlinked, state: 'pending', username: 'ada' })
  api.confirm.mockResolvedValue({ ...unlinked, state: 'active', linked: true, approvalMethod: 'self' })
  const view = mount(TelegramPersonLink, { props: { personId: 12, selfService: true } })
  await flushPromises()
  expect(view.text()).toContain('Confirm my Telegram link')
  expect(view.text()).not.toContain('Approve link')
  await view.findAll('button').find(button => button.text() === 'Confirm my Telegram link')!.trigger('click')
  await flushPromises()
  expect(api.confirm).toHaveBeenCalledWith(12)
  view.unmount()
})

it('shows an unavailable state when the person link cannot be loaded', async () => {
  api.person.mockRejectedValue({ response: { status: 404, data: { detail: 'Person not found' } } })
  const view = mount(TelegramPersonLink, { props: { personId: 12, canManage: true } })
  await flushPromises()
  expect(view.text()).toContain('Telegram linking is not available')
  view.unmount()
})

it('refreshes a pending approval when Telegram becomes linked in another tab', async () => {
  const view = mount(TelegramPersonLink, { props: { personId: 12, canManage: true } })
  await flushPromises()
  api.person.mockResolvedValue({ ...unlinked, state: 'pending', telegramUserId: 12345, displayName: 'Ada Example' })
  window.dispatchEvent(new Event('focus'))
  await flushPromises()
  expect(view.text()).toContain('Telegram user ID: 12345')
  expect(view.text()).toContain('Ada Example')
  expect(view.text()).toContain('Approve link')
  await view.findAll('button').find(button => button.text() === 'Refresh status')!.trigger('click')
  await flushPromises()
  expect(api.person).toHaveBeenCalledTimes(3)
  view.unmount()
})

it('copies the invitation only when requested', async () => {
  const value = 'https://t.me/church_bot?start=example'
  api.invite.mockResolvedValue({ personId: 12, deepLink: value, expiresAt: '2026-12-25T11:30:00' })
  const writeText = vi.fn().mockResolvedValue(undefined)
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  const view = mount(TelegramPersonLink, { props: { personId: 12, canManage: true } })
  try {
    await flushPromises()
    await view.findAll('button').find(button => button.text() === 'Create invite link')!.trigger('click')
    await flushPromises()
    expect(writeText).not.toHaveBeenCalled()
    await view.findAll('button').find(button => button.text() === 'Copy link')!.trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith(value)
    expect(view.text()).toContain('Copied')
  } finally {
    view.unmount()
    if (original) Object.defineProperty(navigator, 'clipboard', original)
    else Reflect.deleteProperty(navigator, 'clipboard')
  }
})
