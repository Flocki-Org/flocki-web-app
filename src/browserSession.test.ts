import { afterEach, describe, expect, it, vi } from 'vitest'
import { accessTokenExpiry, cookieSessionAvailable } from './browserSession'

afterEach(() => {
  vi.unstubAllGlobals()
})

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

describe('cookie session availability', () => {
  it('accepts the API cookie-session JSON from the web origin', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"browser_session":"cookie"}', {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })))
    await expect(cookieSessionAvailable()).resolves.toBe(true)
    expect(fetch).toHaveBeenCalledWith('/api/browser-auth/status', expect.objectContaining({
      credentials: 'omit',
      cache: 'no-store',
    }))
  })

  it('rejects the SPA HTML fallback so the stay-signed-in option stays hidden', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<!DOCTYPE html><html></html>', {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    })))
    await expect(cookieSessionAvailable()).resolves.toBe(false)
  })
})
