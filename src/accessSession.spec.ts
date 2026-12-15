import { afterEach, describe, expect, it, vi } from 'vitest'
import { accessIdentity, canOpenRoute, hasPermission, refreshAccessIdentity, setAccessIdentity, type AccessIdentity } from './accessSession'

const { get, clearProfileAvatarCache } = vi.hoisted(() => ({ get: vi.fn(), clearProfileAvatarCache: vi.fn() }))
vi.mock('@/axios', () => ({ axios: { get } }))
vi.mock('@/profileAvatarCache', () => ({ clearProfileAvatarCache }))
const account = (id: number, attrs: Partial<AccessIdentity> = {}): AccessIdentity => ({
  user: { id, firstName: 'Example', lastName: 'User', email: 'user@example.org' },
  superadmin: false, roles: [], grants: [], ...attrs,
})
const deferred = () => {
  let finish!: (v: { data: AccessIdentity }) => void
  const promise = new Promise<{ data: AccessIdentity }>(resolve => { finish = resolve })
  return { promise, finish }
}
afterEach(() => {
  setAccessIdentity(null)
  vi.resetAllMocks()
})
describe('Access identity', () => {
  it('does not reuse a pending verification from a previous account or replace the current account with its response', async () => {
    const previous = deferred()
    const current = deferred()
    get.mockReturnValueOnce(previous.promise).mockReturnValueOnce(current.promise)
    setAccessIdentity(account(1, { superadmin: true }))
    const oldRequest = refreshAccessIdentity(true)
    setAccessIdentity(account(2))
    const newRequest = refreshAccessIdentity(true)
    try {
      expect(get).toHaveBeenCalledTimes(2)

      previous.finish({ data: account(1, { superadmin: true }) })
      await oldRequest
      expect(accessIdentity.value?.user.id).toBe(2)
      // Closing the old request must not clear the active request’s deduplication.
      expect(refreshAccessIdentity(true)).toBe(newRequest)
      current.finish({ data: account(2, { grants: [{ permission: 'songs.view', scope: 'global' }] }) })
      await newRequest
      expect(hasPermission('songs.view')).toBe(true)
      expect(hasPermission('people.view')).toBe(false)
    } finally {
      previous.finish({ data: account(1) })
      current.finish({ data: account(2) })
      await Promise.all([oldRequest, newRequest])
    }
  })

  it('preserves the signed-in identity on a network failure but clears it on an authoritative 401', async () => {
    setAccessIdentity(account(1, { avatarVersion: '1', avatarCacheScope: 'session', ledMinistryIds: [4] }))
    expect(canOpenRoute('ministry-rosters')).toBe(true)
    expect(canOpenRoute('people')).toBe(false)
    get.mockRejectedValueOnce(new Error('offline'))
    await refreshAccessIdentity(true)
    expect(accessIdentity.value?.user.id).toBe(1)
    get.mockRejectedValueOnce({ response: { status: 401 } })
    await refreshAccessIdentity(true)
    expect(accessIdentity.value).toBeNull()
    expect(canOpenRoute('ministry-rosters')).toBe(false)
    expect(clearProfileAvatarCache).toHaveBeenCalledOnce()
  })
})
