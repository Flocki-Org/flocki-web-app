import { describe, expect, it } from 'vitest'
import { classifyTrelloHealth, connectionLabel, formatConflictValue, mappingStatusLabel, trelloError, type TrelloConnection } from './trello'

const connected: TrelloConnection = {
  id: 'conn-1', status: 'connected', manage: true, memberId: 'member-1', username: 'church',
  displayName: 'Church', scopes: ['read:board:trello'], accessExpiresAt: null, refreshExpiresAt: null,
  lastError: null, paused: false,
}

describe('trelloError', () => {
  it('classifies permission, operational and configuration failures', () => {
    expect(trelloError({ response: { status: 403, data: { detail: 'Integration permission required' } } }).kind).toBe('permission')
    expect(trelloError({ response: { status: 503, data: { detail: 'Trello is not configured on this server' } } }).kind).toBe('operational')
    expect(trelloError({ response: { status: 409, data: { detail: 'This ministry board is already mapped' } } })).toMatchObject({
      kind: 'configuration',
      message: 'This ministry board is already mapped',
    })
  })
})

describe('classifyTrelloHealth', () => {
  it('describes reconnect, pause and connected states', () => {
    expect(classifyTrelloHealth({ ...connected, status: 'reauthorisation_required', lastError: 'Trello access was revoked' }).kind).toBe('configuration')
    expect(classifyTrelloHealth({ ...connected, status: 'paused', paused: true }).message).toContain('paused')
    expect(classifyTrelloHealth(connected).kind).toBe('ok')
    expect(connectionLabel({ ...connected, status: 'reauthorisation_required' })).toBe('Reconnect required')
    expect(mappingStatusLabel('importing')).toBe('Importing')
    expect(formatConflictValue(null)).toBe('—')
  })
})
