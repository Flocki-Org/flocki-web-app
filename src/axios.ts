import { language, formatLocale, tr } from './i18n'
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
  config.headers['Accept-Language'] = language.value === 'en' ? 'en' : formatLocale.value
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
}, error => {
  const data = error.response?.data
  if (typeof data?.detail === 'string') {
    const messages: Record<string, string> = {
      'roster.invitation_unavailable': 'This invitation has been used or is no longer available.',
      'roster.invitation_changed': 'The schedule changed. Review it before confirming.',
      'roster.assignment_changed': 'The assignment changed. Refresh your assignments.',
      'roster.assignment_unavailable': 'Assignment unavailable',
    }
    data.detail = tr(Object.hasOwn(messages, data.code) ? messages[data.code] : data.detail)
  } else if (language.value !== 'en' && Array.isArray(data?.detail)) {
    for (const issue of data.detail) {
      if (issue && typeof issue.msg === 'string' && Array.isArray(issue.loc)) {
        issue.msg = issue.type === 'missing' ? tr('Required field') : tr('Check this value.')
      }
    }
  }
  return Promise.reject(error)
})

export { axios }
