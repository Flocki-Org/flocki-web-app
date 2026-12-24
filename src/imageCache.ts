import { apiPath } from '@/apiOrigin'
import { axios } from '@/axios'

export function isAppImage(url: string): boolean {
  try {
    const path = new URL(url, window.location.origin)
    const base = new URL(axios.defaults.baseURL || window.location.origin, window.location.origin)
    return path.origin === base.origin && /(?:\/api)?\/images\/\d+$/.test(path.pathname)
  } catch {
    return false
  }
}

// Drop the old persistent cache. Protected photos are fetched per view and
// never stored across users; the server rechecks permission on each fetch.
if ('caches' in window) void window.caches.delete('flocki-images-v1').catch(() => false)

export async function fetchAppImage(url: string, signal?: AbortSignal): Promise<string> {
  if (!isAppImage(url)) return url
  const response = await axios.get<Blob>(apiPath(url) || url, { responseType: 'blob', signal })
  return URL.createObjectURL(response.data)
}

export function releaseAppImage(url: string) {
  if (url.startsWith('blob:')) URL.revokeObjectURL(url)
}
