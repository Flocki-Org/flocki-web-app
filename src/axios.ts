import { apiPath, resolveApiBaseUrl } from './apiOrigin'
import axios from 'axios'
import { profileAvatarScope } from '@/profileAvatarCache'
import { camelCase, isArray, isObject, isPlainObject, snakeCase } from 'lodash-es'

const transformData = (data: unknown, func: (key: string) => string): unknown => {
  if (isArray(data)) {
    return data.map((value: unknown) => transformData(value, func))
  }

  if (isPlainObject(data)) {
    const record = data as Record<string, unknown>
    const result: Record<string, unknown> = {}

    Object.keys(record).forEach((key) => {
      const value = record[key]
      result[func(key)] = isObject(value) ? transformData(value, func) : value
    })

    return result
  }

  return data
}

// Reporting uses an explicitly versioned snake_case wire contract, including
// opaque dotted result-cell keys. The generic converter would corrupt both.
const isReportPath = (path: string) => path === '/reports' || path.startsWith('/reports/')

axios.defaults.baseURL = resolveApiBaseUrl()

axios.interceptors.request.use((config) => {
  if (config.data && !isReportPath(apiPath(config.url))) {
    config.data = transformData(config.data, snakeCase)
  }

  return config
})

axios.interceptors.response.use((response) => {
  if (response.data) {
    const path = apiPath(response.config.url)
    // Slack directory keys are opaque IDs and role/group keys include a colon.
    if (!path.startsWith("/integrations/slack") && !isReportPath(path)) response.data = transformData(response.data, camelCase)
    // Derive the scope only from the bearer that the API accepted for this
    // identity, never from the token belonging to whatever login comes next.
    if (['/auth/me', '/auth/me/profile', '/auth/me/avatar'].includes(path) && isPlainObject(response.data)) {
      const { user, avatarVersion } = response.data
      const authHeader = response.config.headers.get('Authorization')
      response.data.avatarCacheScope = typeof user?.id === 'number' && typeof avatarVersion === 'string' &&
        typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? profileAvatarScope(user.id, avatarVersion, authHeader.slice(7))
        : null
    }
  }

  return response
})

export { axios }
