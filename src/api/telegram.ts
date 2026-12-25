import { axios } from '@/axios'

export type TelegramStatusValue = 'disconnected' | 'connecting' | 'connected' | 'error'
export type TelegramLinkState = 'unlinked' | 'pending' | 'active' | 'opted_out' | 'blocked' | 'revoked'
export type TelegramMappingState = 'active' | 'removed' | 'revoked'

export type TelegramStatus = {
  configured: boolean
  enabled: boolean
  status: TelegramStatusValue
  manage: boolean
  botId: number | null
  botUsername: string | null
  botDisplayName: string | null
  verifiedAt: string | null
  webhookRegisteredAt: string | null
  webhookUrl: string | null
  configVersion: number | null
  lastError: string | null
}

export type TelegramPersonLink = {
  personId: number
  linked: boolean
  state: TelegramLinkState
  telegramUserId: number | null
  displayName?: string | null
  username: string | null
  notify: boolean
  approvalMethod: string | null
  approvedAt: string | null
}

export type TelegramInvite = {
  personId: number
  deepLink: string
  expiresAt: string
}

export type TelegramMapping = {
  id: number
  groupId: number
  chatId: number
  threadId: number | null
  chatType: string
  title: string
  state: TelegramMappingState
  verifiedAt: string | null
}

export type TelegramChallenge = {
  groupId: number
  command: string
  expiresAt: string
  instructions: string
}

export type TelegramDelivery = {
  id: number
  eventId: number
  targetKind: string
  targetId: string
  status: string
  outcome: string | null
  attempts: number
  lastError: string | null
  providerMessageId: string | null
  sentAt: string | null
  updatedAt: string | null
}

export type TelegramErrorKind = 'configuration' | 'operational' | 'permission' | 'unknown'

export type TelegramErrorInfo = {
  status?: number
  message: string
  kind: TelegramErrorKind
  code?: string
  replaceRequired: boolean
}

const statusPath = '/integrations/telegram'

export function telegramError(error: unknown, fallback = 'Could not complete this Telegram request. Try again.'): TelegramErrorInfo {
  const response = (error as { response?: { status?: number; data?: { detail?: unknown } } }).response
  const status = response?.status
  const detail = response?.data?.detail
  let message = fallback
  let code: string | undefined
  let replaceRequired = false

  if (typeof detail === 'string' && detail.trim()) {
    message = detail
  } else if (detail && typeof detail === 'object') {
    const nested = detail as { detail?: unknown; code?: unknown; replaceRequired?: unknown; replace_required?: unknown }
    if (typeof nested.detail === 'string' && nested.detail.trim()) message = nested.detail
    if (typeof nested.code === 'string') code = nested.code
    replaceRequired = nested.replaceRequired === true || nested.replace_required === true
  }

  const kind: TelegramErrorKind =
    status === 401 || status === 403 ? 'permission'
      : status === 503 || /unavailable|could not be reached|try again later/i.test(message) ? 'operational'
        : status === 409 || status === 422 || /token|webhook|bot|connect|disabled|not enabled|configuration/i.test(message)
          ? 'configuration'
          : 'unknown'

  return { status, message, kind, code, replaceRequired }
}

export function classifyTelegramHealth(status: TelegramStatus | null): { kind: TelegramErrorKind | 'ok'; message: string } {
  if (!status) return { kind: 'unknown', message: 'Telegram status is unavailable.' }
  if (status.status === 'connecting') return { kind: 'configuration', message: 'Telegram setup was interrupted. Reconnect the same bot to finish.' }
  if (status.status === 'error' || status.lastError) {
    const message = status.lastError || 'Telegram configuration needs attention.'
    const operational = /unavailable|timeout|temporar|retry|network/i.test(message)
    return { kind: operational ? 'operational' : 'configuration', message }
  }
  if (!status.configured) return { kind: 'ok', message: 'Telegram is not connected.' }
  if (!status.enabled) return { kind: 'ok', message: 'Telegram is connected and paused.' }
  return { kind: 'ok', message: 'Telegram is connected and enabled.' }
}

export const telegramApi = {
  status: () => axios.get<TelegramStatus>(statusPath).then(r => r.data),
  connect: (token: string, replaceWebhook = false) =>
    axios.post<TelegramStatus>(statusPath + '/connect', { token, replaceWebhook }).then(r => r.data),
  verify: () => axios.post<TelegramStatus>(statusPath + '/verify').then(r => r.data),
  test: (chatId: number) => axios.post<{ sent: boolean }>(statusPath + '/test', { chatId }).then(r => r.data),
  enable: () => axios.post<TelegramStatus>(statusPath + '/enable').then(r => r.data),
  disable: () => axios.post<TelegramStatus>(statusPath + '/disable').then(r => r.data),
  disconnect: () => axios.post<TelegramStatus>(statusPath + '/disconnect').then(r => r.data),
  rotate: (token: string, replaceWebhook = false) =>
    axios.post<TelegramStatus>(statusPath + '/rotate', { token, replaceWebhook }).then(r => r.data),
  groups: () => axios.get<{ items: TelegramMapping[] }>(statusPath + '/groups').then(r => r.data.items ?? []),
  challenge: (groupId: number) =>
    axios.post<TelegramChallenge>(statusPath + '/groups/challenge', { groupId }).then(r => r.data),
  revokeMapping: (mappingId: number) =>
    axios.post<TelegramMapping>(statusPath + '/groups/' + mappingId + '/revoke').then(r => r.data),
  deliveries: (status?: string, limit = 50) =>
    axios.get<{ items: TelegramDelivery[] }>(statusPath + '/deliveries', {
      params: { ...(status ? { status } : {}), limit },
    }).then(r => r.data.items ?? []),
  retryDelivery: (deliveryId: number) =>
    axios.post<{ id: number; status: string }>(statusPath + '/deliveries/' + deliveryId + '/retry').then(r => r.data),
  person: (personId: number) =>
    axios.get<TelegramPersonLink>(`/people/${personId}/integrations/telegram`).then(r => r.data),
  invite: (personId: number) =>
    axios.post<TelegramInvite>(`/people/${personId}/integrations/telegram/invite`).then(r => r.data),
  approve: (personId: number) =>
    axios.post<TelegramPersonLink>(`/people/${personId}/integrations/telegram/approve`).then(r => r.data),
  confirm: (personId: number) =>
    axios.post<TelegramPersonLink>(`/people/${personId}/integrations/telegram/confirm`).then(r => r.data),
  revoke: (personId: number) =>
    axios.post<TelegramPersonLink>(`/people/${personId}/integrations/telegram/revoke`).then(r => r.data),
}
