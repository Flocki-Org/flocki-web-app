import { setAccessIdentity } from '@/accessSession'
import axiosClient, { isAxiosError, type AxiosInstance } from 'axios'
import type { useAuth } from '@websanova/vue-auth'

const storageKey = 'flocki_browser_refresh'
const refreshMarginMs = 45_000

function getRefreshToken() {
  return window.sessionStorage.getItem(storageKey)
}

function setRefreshToken(token: string | null) {
  if (token) window.sessionStorage.setItem(storageKey, token)
  else window.sessionStorage.removeItem(storageKey)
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

let revokeSession: (() => Promise<void>) | undefined

export function endBrowserSession() {
  return revokeSession?.() ?? Promise.resolve()
}

export function installBrowserRenewal(api: AxiosInstance, auth: ReturnType<typeof useAuth>) {
  // A separate transport avoids recursively running the authenticated interceptors.
  const renewal = axiosClient.create({ baseURL: api.defaults.baseURL, timeout: 12_000 })
  let pending: Promise<boolean> | null = null
  let signingOut = false
  const expired = () => {
    setRefreshToken(null)
    setAccessIdentity(null)
    void auth.logout({ makeRequest: false, redirect: { name: 'login' } })
  }

  api.interceptors.response.use(response => {
    const requestPath = response.config.url?.replace(/^\//, '')
    if (requestPath === 'auth/web-login') {
      const token = (response.data as { refreshToken?: string }).refreshToken
      setRefreshToken(token || null)
    }
    return response
  })

  api.interceptors.request.use(async request => {
    const path = request.url?.replace(/^\//, '')
    if (signingOut || path === 'auth/web-login' || path === 'login' || path?.startsWith('login_with_google')) return request
    const access = auth.token()
    const expiry = access ? accessTokenExpiry(access) : 0
    const refresh = getRefreshToken()
    if (!refresh) {
      if (access && expiry <= Date.now()) {
        expired()
        if (path !== 'church') throw new Error('Session expired. Sign in again.')
      }
      return request
    }
    if (expiry > Date.now() + refreshMarginMs) return request

    if (!pending) {
      pending = (async () => {
        try {
          const { data } = await renewal.post<{ access_token: string; refresh_token: string }>('/auth/refresh', { refresh_token: refresh })
          if (getRefreshToken() !== refresh) return false
          setRefreshToken(data.refresh_token)
          if (!signingOut) auth.token(undefined, data.access_token)
          return !signingOut
        } catch (error) {
          if (isAxiosError(error) && (error.response?.status === 401 || error.response?.status === 403)) {
            if (getRefreshToken() === refresh) expired()
            return false
          }
          // A temporary outage should not sign the user out. Let a still-valid
          // access token go through, otherwise let the action report the error
          // without sending it under expired credentials or replaying writes.
          if (expiry <= Date.now()) throw error
          return true
        }
      })().finally(() => { pending = null })
    }
    if (!(await pending) && path !== 'church') throw new Error('Session expired. Sign in again.')
    return request
  })

  revokeSession = async () => {
    signingOut = true
    try {
      // If an in-flight renewal rotates the token, revoke the new one.
      await pending?.catch(() => undefined)
      const refresh = getRefreshToken()
      setRefreshToken(null)
      setAccessIdentity(null)
      if (refresh) await renewal.post('/auth/logout', { refresh_token: refresh }).catch(() => undefined)
    } finally {
      signingOut = false
    }
  }
}
