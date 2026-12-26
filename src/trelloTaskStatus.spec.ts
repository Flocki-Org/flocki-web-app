import { describe, expect, it } from 'vitest'
import { trelloCardUrl, trelloStatusLabel, trelloTaskLink } from './trelloTaskStatus'

describe('trelloTaskLink', () => {
  it('reads camelCased status and keeps a mapped card URL', () => {
    expect(trelloTaskLink({ status: 'synced', url: 'https://trello.com/c/cardHymn' })).toEqual({
      status: 'synced',
      url: 'https://trello.com/c/cardHymn',
    })
    expect(trelloTaskLink({ status: 'pending' })).toEqual({ status: 'pending' })
  })

  it('omits local-only and unknown payloads', () => {
    expect(trelloTaskLink(undefined)).toBeNull()
    expect(trelloTaskLink({ status: 'archived' })).toBeNull()
  })

  it('shows Open in Trello only for a Trello card URL', () => {
    expect(trelloCardUrl('https://trello.com/c/abc123')).toBe('https://trello.com/c/abc123')
    expect(trelloCardUrl('https://example.com/c/abc123')).toBeNull()
    expect(trelloCardUrl('javascript:alert(1)')).toBeNull()
    expect(trelloTaskLink({ status: 'conflict', url: 'https://evil.example/c/abc' })).toEqual({ status: 'conflict' })
  })

  it('keeps pending, conflict, failed, and outside-scope labels distinct', () => {
    expect(['pending', 'conflict', 'failed', 'outside_scope'].map(status => trelloStatusLabel(status as 'pending')))
      .toEqual(['Trello sync pending', 'Trello conflict', 'Trello sync failed', 'Outside Trello scope'])
  })
})
