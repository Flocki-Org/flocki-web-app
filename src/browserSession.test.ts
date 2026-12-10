import { describe, expect, it } from 'vitest'
import { accessTokenExpiry } from './browserSession'

describe('browser session access expiry', () => {
  it('reads the expiry time from a URL-safe JWT payload', () => {
    const payload = btoa(JSON.stringify({ exp: 123 })).replaceAll('=', '')
    expect(accessTokenExpiry('header.' + payload + '.signature')).toBe(123_000)
  })
  it('treats malformed or undated tokens as expired', () => {
    expect(accessTokenExpiry('broken')).toBe(0)
    expect(accessTokenExpiry('header.e30.signature')).toBe(0)
  })
})
