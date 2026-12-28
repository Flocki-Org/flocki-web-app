import { tr } from '@/i18n'
import { apiPath, apiUrl, resolveApiBaseUrl } from '@/apiOrigin'
import { setAccessIdentity } from '@/accessSession'
import { clearProfileAvatarCache } from '@/profileAvatarCache'
import axiosClient, { isAxiosError, type AxiosInstance } from 'axios'
import type { useAuth } from '@websanova/vue-auth'

const legacyKey = 'flocki_browser_refresh'
const browserHint = 'flocki_first_party_session'
const refreshMarginMs = 45_000
const browserHeaders = { 'X-Flocki-Browser': '1' }

export const browserLoginUrl = new URL(apiUrl('/browser-auth/login'), window.location.origin).href

export async function cookieSessionAvailable(signal?: AbortSignal) {
  try {
    const response = await fetch(apiUrl('/browser-auth/status'), { credentials: 'omit', cache: 'no-store', signal })
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return false
    return (await response.json()).browser_session === 'cookie'
  } catch {
    return false
  }
}

export function accessTokenExpiry(token: string) {
  try {
    const encoded = token.split('.')[1]
    if (!encoded) return 0
    const claims = JSON.parse(atob(encoded.replaceAll('-', '+').replaceAll('_', '/'))) as { exp?: unknown }
    return typeof claims.exp === 'number' ? claims.exp * 1000 : 0
  } catch {
    return 0
  }
}

const pathOf = (url?: string) => apiPath(url)
const hasBrowserSession = () => window.localStorage.getItem(browserHint) === '1'
const legacyRefresh = () => window.sessionStorage.getItem(legacyKey)

function clearRenewalState() {
  window.localStorage.removeItem(browserHint)
  window.sessionStorage.removeItem(legacyKey)
}

let revokeSession: (() => Promise<void>) | undefined

export function endBrowserSession() {
  return revokeSession?.() ?? Promise.resolve()
}

export function installBrowserRenewal(api: AxiosInstance, auth: ReturnType<typeof useAuth>) {
  const firstParty = axiosClient.create({ baseURL: resolveApiBaseUrl(), headers: browserHeaders, timeout: 70_000 })
  const legacy = axiosClient.create({ baseURL: api.defaults.baseURL, timeout: 20_000 })
  let pending: Promise<boolean> | null = null
  let signingOut = false
  const expired = () => {
    clearRenewalState()
    setAccessIdentity(null)
    void auth.logout({ makeRequest: false, redirect: { name: 'login' } })
  }

  api.interceptors.response.use(response => {
    const path = pathOf(response.config.url)
    if (['/browser-auth/login', '/auth/web-login', '/login', '/login_with_google_token', '/auth/accept-invite'].includes(path)) {
      clearProfileAvatarCache()
    }
    if (path === '/browser-auth/login') {
      window.sessionStorage.removeItem(legacyKey)
      // This is a hint for startup, not a credential. Only the HttpOnly cookie can renew.
      window.localStorage.setItem(browserHint, '1')
    } else if (path === '/auth/web-login') {
      clearRenewalState()
      const token = (response.data as { refreshToken?: string }).refreshToken
      if (token) window.sessionStorage.setItem(legacyKey, token)
    }
    return response
  })

  async function exchange() {
    if (pending) return pending
    const cookieMode = hasBrowserSession()
    const token = legacyRefresh()
    if (!cookieMode && !token) return false
    pending = (async () => {
      try {
        if (cookieMode) {
          const { data } = await firstParty.post<{ access_token: string }>('/browser-auth/refresh')
          if (!hasBrowserSession() || signingOut) return false
          auth.token(undefined, data.access_token)
        } else {
          const { data } = await legacy.post<{ access_token: string; refresh_token: string }>('/auth/refresh', { refresh_token: token })
          if (legacyRefresh() !== token) return false
          window.sessionStorage.setItem(legacyKey, data.refresh_token)
          if (signingOut) return false
          auth.token(undefined, data.access_token)
        }
        return true
      } catch (error) {
        if (isAxiosError(error) && error.response?.status === 401) {
          expired()
          return false
        }
        throw error
      }
    })().finally(() => { pending = null })
    return pending
  }

  api.interceptors.request.use(async request => {
    const path = pathOf(request.url)
    if (signingOut || path.startsWith('/browser-auth/') || path === '/login' || path === '/auth/web-login' ||
        path === '/login_with_google_token' || path === '/auth/accept-invite') return request
    const access = auth.token()
    const expiry = access ? accessTokenExpiry(access) : 0
    if (!hasBrowserSession() && !legacyRefresh()) {
      if (access && expiry <= Date.now()) expired()
      return request
    }
    if (expiry > Date.now() + refreshMarginMs) return request
    try {
      if (await exchange()) return request
    } catch (error) {
      // A transient connection failure is not an expired login.
      if (expiry > Date.now()) return request
      throw error
    }
    throw new Error(tr('Session expired. Sign in again.'))
  })

  revokeSession = async () => {
    signingOut = true
    clearProfileAvatarCache()
    try {
      await pending?.catch(() => undefined)
      const token = legacyRefresh()
      if (hasBrowserSession()) await firstParty.post('/browser-auth/logout')
      else if (token) await legacy.post('/auth/logout', { refresh_token: token })
      clearRenewalState()
      setAccessIdentity(null)
    } finally {
      signingOut = false
    }
  }

  return async () => {
    if (!hasBrowserSession()) return
    const token = auth.token()
    if (token && accessTokenExpiry(token) > Date.now() + refreshMarginMs) return
    // A cold or unavailable API is not an expired session.
    await exchange()
  }
}
