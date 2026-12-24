export const API_PREFIX = '/api'

export function resolveApiBaseUrl() {
  return API_PREFIX
}

export function apiPath(url?: string) {
  if (!url) return ''
  const path = new URL(url, window.location.origin).pathname
  if (path === API_PREFIX) return '/'
  return path.startsWith(`${API_PREFIX}/`) ? path.slice(API_PREFIX.length) : path
}

export function apiUrl(path: string) {
  const suffix = path.startsWith('/') ? path : `/${path}`
  return `${API_PREFIX}${suffix}`
}
