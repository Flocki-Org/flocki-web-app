import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearProfileAvatarCache, loadProfileAvatar, profileAvatarScope } from './profileAvatarCache'

const id = '591bf064-f0f0-4a15-8b58-fd42dc850b20'
const renewed = '59fbf064-f0f0-4a15-8b58-fd42dc850b25'
const token = (sub: string, sid?: string, exp = 100) => 'a.' + btoa(JSON.stringify({ sub, sid, exp })).replace(/=+$/, '') + '.b'
const key = profileAvatarScope(1, 'version', token('1', id))!
const photo = new Blob(['test'], { type: 'image/jpeg' })
const get = () => vi.fn(async () => photo)

afterEach(() => {
  clearProfileAvatarCache()
  vi.restoreAllMocks()
})

describe('current account photo tab cache', () => {
  it('uses the session id, not the token or expiry, but requires the same account', () => {
    expect(profileAvatarScope(1, 'version', token('1', id, 9000))).toBe(key)
    expect(profileAvatarScope(2, 'version', token('1', id))).toBeNull()
    expect(profileAvatarScope(1, 'version', token('1'))).toBeNull()
    expect(profileAvatarScope(1, 'version', 'invalid')).toBeNull()
    expect(profileAvatarScope(1, 'version', token('1', renewed))).not.toBe(key)
  })

  it('downloads once for simultaneous views and reuses the photo on a later mount', async () => {
    const fetchPhoto = get()
    const [a, b] = await Promise.all([loadProfileAvatar(key, fetchPhoto), loadProfileAvatar(key, fetchPhoto)])
    expect(a).toBe('data:image/jpeg;base64,dGVzdA==')
    expect(b).toBe(a)
    await expect(loadProfileAvatar(key, fetchPhoto)).resolves.toBe(a)
    expect(fetchPhoto).toHaveBeenCalledTimes(1)
  })

  it('rejects a previous account, login, or photo revision; stores only the latest photo', async () => {
    const fetchPhoto = get()
    for (const scope of [
      key,
      profileAvatarScope(1, 'version', token('1', renewed))!,
      profileAvatarScope(2, 'version', token('2', renewed))!,
      profileAvatarScope(2, 'replacement', token('2', renewed))!,
      key,
    ]) await loadProfileAvatar(scope, fetchPhoto)
    expect(fetchPhoto).toHaveBeenCalledTimes(5)
    expect(sessionStorage.length).toBe(1)
  })

  it('never persists with no session binding, unsupported image, or oversized photo', async () => {
    await loadProfileAvatar(null, get())
    await loadProfileAvatar(key, async () => new Blob(['test'], { type: 'image/png' }))
    await loadProfileAvatar(key, async () => new Blob([new Uint8Array(260_000)], { type: 'image/jpeg' }))
    expect(sessionStorage.length).toBe(0)
  })

  it('expires the local entry and falls back without storage permissions', async () => {
    const fetchPhoto = get()
    await loadProfileAvatar(key, fetchPhoto)
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 31 * 60_000)
    await loadProfileAvatar(key, fetchPhoto)
    expect(fetchPhoto).toHaveBeenCalledTimes(2)
    clearProfileAvatarCache()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('disabled') })
    await expect(loadProfileAvatar(key, fetchPhoto)).resolves.toBe(photo)
    expect(sessionStorage.length).toBe(0)
  })

  it('invalidates in-flight writes when signing out or changing photos', async () => {
    let complete!: (blob: Blob) => void
    const request = loadProfileAvatar(key, () => new Promise(resolve => { complete = resolve }))
    clearProfileAvatarCache()
    complete(photo)
    await request
    expect(sessionStorage.length).toBe(0)
  })
})
