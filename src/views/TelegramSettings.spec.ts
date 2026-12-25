import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import TelegramSettings from './TelegramSettings.vue'

const api = vi.hoisted(() => ({
  status: vi.fn(), connect: vi.fn(), verify: vi.fn(), test: vi.fn(), enable: vi.fn(),
  disable: vi.fn(), disconnect: vi.fn(), rotate: vi.fn(), groups: vi.fn(), challenge: vi.fn(),
  revokeMapping: vi.fn(), deliveries: vi.fn(), retryDelivery: vi.fn(),
}))
const http = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock('@/api/telegram', async () => {
  const actual = await vi.importActual<typeof import('@/api/telegram')>('@/api/telegram')
  return { ...actual, telegramApi: api }
})
vi.mock('@/axios', () => ({ axios: http }))

const disconnected = {
  configured: false, enabled: false, status: 'disconnected', manage: true, botId: null,
  botUsername: null, botDisplayName: null, verifiedAt: null, webhookRegisteredAt: null,
  webhookUrl: null, configVersion: null, lastError: null,
}
const connected = {
  ...disconnected, configured: true, status: 'connected', botId: 11, botUsername: 'citychurch_bot',
  botDisplayName: 'CityChurch', verifiedAt: '2026-12-25T11:00:00', webhookRegisteredAt: '2026-12-25T11:00:00',
  webhookUrl: 'https://flocki.cloud/api/webhooks/telegram/abc', configVersion: 1,
}

beforeEach(() => {
  vi.resetAllMocks()
  api.status.mockResolvedValue(disconnected)
  api.groups.mockResolvedValue([])
  api.deliveries.mockResolvedValue([])
  http.get.mockResolvedValue({ data: { items: [{ id: 8, name: 'Band' }], total: 1 } })
})

async function render() {
  const view = mount(TelegramSettings, { attachTo: document.body, global: { stubs: { RouterLink: RouterLinkStub } } })
  await flushPromises()
  return view
}

it('connects with a token, clears the field, and never keeps the secret on screen', async () => {
  api.connect.mockResolvedValue({ ...connected, enabled: false })
  const view = await render()
  expect(view.text()).toContain('Create a bot with BotFather')
  await view.get('[name="telegram-token"]').setValue('123:secret-token')
  await view.findAll('button').find(button => button.text() === 'Connect Telegram')!.trigger('click')
  await flushPromises()
  expect(api.connect).toHaveBeenCalledWith('123:secret-token', false)
  expect((view.get('[name="telegram-rotate-token"]').element as HTMLInputElement).value).toBe('')
  expect(view.text()).not.toContain('123:secret-token')
  expect(view.text()).toContain('@citychurch_bot')
  view.unmount()
})

it('asks for confirmation before replacing a foreign webhook', async () => {
  api.connect.mockRejectedValueOnce({
    response: { status: 409, data: { detail: { code: 'foreign_webhook', replace_required: true, detail: 'This bot already has a webhook. Confirm replacement to continue.' } } },
  }).mockResolvedValueOnce({ ...connected, enabled: false })
  const view = await render()
  await view.get('[name="telegram-token"]').setValue('123:secret-token')
  await view.findAll('button').find(button => button.text() === 'Connect Telegram')!.trigger('click')
  await flushPromises()
  expect(view.text()).toContain('This bot already has a webhook')
  await view.findAll('button').find(button => button.text() === 'Replace foreign webhook')!.trigger('click')
  await flushPromises()
  expect(api.connect).toHaveBeenLastCalledWith('123:secret-token', true)
  view.unmount()
})

it('hides management tabs when the signed-in user cannot manage Telegram', async () => {
  api.status.mockResolvedValue({ ...connected, manage: false, enabled: true })
  const view = await render()
  expect(view.text()).toContain('An administrator with integration access')
  expect(view.text()).not.toContain('Group mapping')
  expect(view.text()).not.toContain('Delivery history')
  view.unmount()
})

it('shows mapping instructions and retries a filtered delivery', async () => {
  api.status.mockResolvedValue({ ...connected, enabled: true })
  api.groups.mockResolvedValue([{ id: 3, groupId: 8, chatId: -100, threadId: null, chatType: 'supergroup', title: 'Band chat', state: 'active', verifiedAt: '2026-12-25T11:05:00' }])
  api.challenge.mockResolvedValue({ groupId: 8, command: '/map opaque', expiresAt: '2026-12-25T11:20:00', instructions: 'Add the bot to the Telegram group, then a Telegram administrator must send this command in that group.' })
  api.deliveries.mockResolvedValue([{ id: 18, eventId: 44, targetKind: 'telegram_dm', targetId: '12', status: 'blocked', outcome: 'permanent', attempts: 0, lastError: 'telegram private link is missing', providerMessageId: null, sentAt: null, updatedAt: '2026-12-25T11:40:00' }])
  api.retryDelivery.mockResolvedValue({ id: 18, status: 'pending' })
  const view = await render()
  await view.findAll('button').find(button => button.text() === 'Group mapping')!.trigger('click')
  await flushPromises()
  expect(view.text()).toContain('Band chat')
  await view.get('[name="telegram-group"]').setValue('8')
  await view.findAll('button').find(button => button.text() === 'Create challenge')!.trigger('click')
  await flushPromises()
  expect(view.text()).toContain('/map opaque')
  expect(view.text()).toContain('Telegram administrator must send')
  await view.findAll('button').find(button => button.text() === 'Delivery history')!.trigger('click')
  await flushPromises()
  await view.get('[name="delivery-status"]').setValue('blocked')
  await flushPromises()
  expect(api.deliveries).toHaveBeenCalledWith('blocked')
  expect(view.text()).toContain('telegram private link is missing')
  await view.findAll('button').find(button => button.text() === 'Retry')!.trigger('click')
  await flushPromises()
  expect(api.retryDelivery).toHaveBeenCalledWith(18)
  view.unmount()
})

it('distinguishes a configuration load failure from an empty disconnected state', async () => {
  api.status.mockRejectedValue({ response: { status: 503, data: { detail: 'Telegram unavailable' } } })
  const view = await render()
  expect(view.get('[role="alert"]').text()).toContain('Operational error')
  expect(view.text()).toContain('Telegram unavailable')
  view.unmount()
})

it('refreshes mappings on return and provides a manual refresh', async () => {
  api.status.mockResolvedValue({ ...connected, enabled: true })
  const view = await render()
  await view.findAll('button').find(button => button.text() === 'Group mapping')!.trigger('click')
  await flushPromises()
  api.groups.mockResolvedValue([{ id: 3, groupId: 8, chatId: -100, title: 'New chat', state: 'active' }])
  window.dispatchEvent(new Event('focus'))
  await flushPromises()
  expect(view.text()).toContain('New chat')
  await view.findAll('button').find(button => button.text() === 'Refresh mappings')!.trigger('click')
  await flushPromises()
  expect(api.groups).toHaveBeenCalledTimes(4)
  view.unmount()
})

it('clears foreign-webhook confirmation when the token changes', async () => {
  api.connect.mockRejectedValue({ response: { status: 409, data: { detail: { code: 'foreign_webhook', replace_required: true } } } })
  const view = await render()
  await view.get('[name="telegram-token"]').setValue('123:first-token')
  await view.findAll('button').find(b => b.text() === 'Connect Telegram')!.trigger('click')
  await flushPromises()
  expect(view.text()).toContain('Replace foreign webhook')
  await view.get('[name="telegram-token"]').setValue('456:other-token')
  expect(view.text()).not.toContain('Replace foreign webhook')
  view.unmount()
})
it('permits recovering a reserved but interrupted connection', async () => {
  api.status.mockResolvedValue({ ...connected, status: 'connecting' })
  const view = await render()
  expect(view.text()).toContain('Reconnect required')
  expect(view.text()).toContain('Reconnect Telegram')
  expect(view.text()).toContain('disconnect to remove the bot')
  view.unmount()
})

it('offers disconnect to recover an errored configured bot without a registered webhook', async () => {
  api.status.mockResolvedValue({ ...connected, status: 'error', webhookRegisteredAt: null })
  api.disconnect.mockResolvedValue(disconnected)
  const view = await render()
  expect(view.text()).toContain('Reconnect required')
  expect(view.text()).toContain('Reconnect Telegram')
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  await view.findAll('button').find(button => button.text() === 'Disconnect')!.trigger('click')
  await flushPromises()
  expect(api.disconnect).toHaveBeenCalledTimes(1)
  expect(view.text()).toContain('Connect Telegram')
  confirm.mockRestore()
  view.unmount()
})

it('keeps technical controls in the advanced section and test delivery disabled when paused', async () => {
  api.status.mockResolvedValue(connected)
  const view = await render()
  expect(view.get('details').attributes('open')).toBeUndefined()
  expect(view.get('details').text()).toContain('Webhook URL')
  expect(view.get('[name="telegram-chat-id"]').attributes('disabled')).toBeDefined()
  expect(view.findAll('button').find(b => b.text() === 'Enable')?.attributes('disabled')).toBeUndefined()
  expect(view.text()).toContain('Map groups (optional)')
  view.unmount()
})

it('shows the Flocki group name and copies the temporary mapping command only on request', async () => {
  api.status.mockResolvedValue({ ...connected, enabled: true })
  api.groups.mockResolvedValue([{ id: 3, groupId: 8, chatId: -100, threadId: 9, chatType: 'supergroup', title: 'Band chat', state: 'active', verifiedAt: null }])
  api.challenge.mockResolvedValue({ groupId: 8, command: '/map example', expiresAt: '2026-12-25T11:20:00', instructions: 'Send the command in the group.' })
  const writeText = vi.fn().mockResolvedValue(undefined)
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  const view = await render()
  try {
    await view.findAll('button').find(b => b.text() === 'Group mapping')!.trigger('click')
    await flushPromises()
    expect(view.text()).toContain('Band → Band chat')
    expect(view.text()).toContain('Topic 9')
    await view.get('[name="telegram-group"]').setValue('8')
    await view.findAll('button').find(b => b.text() === 'Create challenge')!.trigger('click')
    await flushPromises()
    expect(writeText).not.toHaveBeenCalled()
    await view.findAll('button').find(b => b.text() === 'Copy')!.trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith('/map example')
    expect(view.text()).toContain('Copied')
    await view.get('[name="telegram-group"]').setValue('')
    expect(view.text()).not.toContain('/map example')
  } finally {
    view.unmount()
    if (original) Object.defineProperty(navigator, 'clipboard', original)
    else Reflect.deleteProperty(navigator, 'clipboard')
  }
})
