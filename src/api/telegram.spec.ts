import { describe, expect, it } from 'vitest'
import { classifyTelegramHealth, telegramError, type TelegramStatus } from './telegram'

const connected: TelegramStatus = {
  configured: true, enabled: true, status: 'connected', manage: true, botId: 11,
  botUsername: 'citychurch_bot', botDisplayName: 'CityChurch', verifiedAt: '2026-12-25T11:00:00',
  webhookRegisteredAt: '2026-12-25T11:00:00', webhookUrl: 'https://flocki.cloud/api/webhooks/telegram/abc',
  configVersion: 1, lastError: null,
}

describe('telegramError', () => {
  it('reads a foreign webhook confirmation from either field casing', () => {
    expect(telegramError({
      response: { status: 409, data: { detail: { code: 'foreign_webhook', replace_required: true, detail: 'This bot already has a webhook. Confirm replacement to continue.' } } },
    })).toMatchObject({
      kind: 'configuration',
      replaceRequired: true,
      code: 'foreign_webhook',
      message: 'This bot already has a webhook. Confirm replacement to continue.',
    })
  })

  it('classifies permission and operational failures', () => {
    expect(telegramError({ response: { status: 403, data: { detail: 'Missing permission' } } }).kind).toBe('permission')
    expect(telegramError({ response: { status: 503, data: { detail: 'Telegram unavailable' } } }).kind).toBe('operational')
  })
})

describe('classifyTelegramHealth', () => {
  it('treats last_error as a configuration problem unless it looks temporary', () => {
    expect(classifyTelegramHealth({ ...connected, status: 'error', lastError: 'invalid credentials' }).kind).toBe('configuration')
    expect(classifyTelegramHealth({ ...connected, lastError: 'Telegram unavailable' }).kind).toBe('operational')
    expect(classifyTelegramHealth(connected).kind).toBe('ok')
  })
})
