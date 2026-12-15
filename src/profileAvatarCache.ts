// Only the authenticated account photo is cached, never directory photos.
// A single bounded entry in this tab survives a reload but not a new login.
const storageKey = 'flocki_self_avatar_v1'
const limit = 256 * 1024
const lifetimeMs = 30 * 60_000
const jpegPrefix = 'data:image/jpeg;base64,'
const sessionIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
type Entry = { key: string; expiresAt: number; src: string }
type FetchPhoto = (signal: AbortSignal) => Promise<Blob>
let pending: { key: string; controller: AbortController; result: Promise<Blob | string> } | undefined

export function profileAvatarScope(userId: number, version: string, accessToken?: string): string | null {
  try {
    const encoded = accessToken?.split('.')[1]
    if (!encoded) return null
    const { sub, sid } = JSON.parse(atob(encoded.replaceAll('-', '+').replaceAll('_', '/')))
    // This claim is a cache namespace, NOT authentication. The UI separately
    // requires an API-verified identity before calculating or using the scope.
    if (sub !== String(userId) || typeof sid !== 'string' || !sessionIdPattern.test(sid)) return null
    return JSON.stringify([userId, sid, version])
  } catch {
    return null
  }
}

export function clearProfileAvatarCache() {
  pending?.controller.abort()
  pending = undefined
  try { sessionStorage.removeItem(storageKey) } catch { /* Browser storage can be unavailable. */ }
}

function readEntry(key: string): string | undefined {
  try {
    const raw = sessionStorage.getItem(storageKey)
    if (!raw) return
    const entry: Partial<Entry> = JSON.parse(raw)
    if (entry.key === key && typeof entry.src === 'string' && entry.src.length <= limit &&
        entry.src.startsWith(jpegPrefix) && typeof entry.expiresAt === 'number' &&
        entry.expiresAt > Date.now() && entry.expiresAt <= Date.now() + lifetimeMs) return entry.src
    sessionStorage.removeItem(storageKey)
  } catch { /* Fall back to an authenticated request. */ }
}

function dataUrl(photo: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(reader.error)
    reader.onerror = () => reject(reader.error)
    reader.onabort = () => reject(reader.error)
    reader.readAsDataURL(photo)
  })
}

export function loadProfileAvatar(key: string | null, fetchPhoto: FetchPhoto): Promise<Blob | string> {
  if (!key) {
    clearProfileAvatarCache()
    return fetchPhoto(new AbortController().signal)
  }
  const cached = readEntry(key)
  if (cached) return Promise.resolve(cached)
  if (pending?.key === key) return pending.result

  clearProfileAvatarCache()
  const controller = new AbortController()
  const result = fetchPhoto(controller.signal).then(async photo => {
    if (controller.signal.aborted || photo.type !== 'image/jpeg' || !photo.size || photo.size > limit * 0.75) return photo
    try {
      const src = await dataUrl(photo)
      if (controller.signal.aborted || src.length > limit || !src.startsWith(jpegPrefix)) return photo
      sessionStorage.setItem(storageKey, JSON.stringify({ key, expiresAt: Date.now() + lifetimeMs, src } satisfies Entry))
      return src
    } catch {
      return photo
    }
  }).finally(() => {
    if (pending?.controller === controller) pending = undefined
  })
  pending = { key, controller, result }
  return result
}
