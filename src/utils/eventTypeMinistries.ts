export type MinistryOption = { id: number; name: string; ministryType?: string | null }

/** Default event-type links, keyed by the original preloaded type name. */
export const DEFAULT_EVENT_TYPE_MINISTRY_KEYS: Record<string, string[]> = {
  'Sunday Service': ['service-leading', 'preaching', 'worship', 'corporate-bible-reading', 'ushers', 'hospitality'],
  'Special Service': ['service-leading', 'preaching', 'worship', 'corporate-bible-reading', 'ushers', 'hospitality'],
  'Bible Study': ['bible-study'],
  'Prayer Meeting': ['prayer'],
  'Youth / Kids': ['youth', 'childrens-ministry'],
  'Social / Community': ['outreach'],
  'Church Meeting': ['eldership', 'diaconate'],
  'Ministry Gathering': [],
}

export function defaultMinistryKeysForType(typeName: string) {
  return DEFAULT_EVENT_TYPE_MINISTRY_KEYS[typeName] ?? []
}

export function isDefaultLink(typeName: string, ministryType?: string | null) {
  return Boolean(ministryType && defaultMinistryKeysForType(typeName).includes(ministryType))
}

export function ministryIdsOf(type: { ministryIds?: number[] | null; ministries?: { id: number }[] | null }) {
  if (Array.isArray(type.ministryIds)) return type.ministryIds
  if (Array.isArray(type.ministries)) return type.ministries.map((item) => item.id)
  return []
}

export function eventTypeIdsOf(ministry: { eventTypeIds?: number[] | null; eventTypes?: { id: number }[] | null }) {
  if (Array.isArray(ministry.eventTypeIds)) return ministry.eventTypeIds
  if (Array.isArray(ministry.eventTypes)) return ministry.eventTypes.map((item) => item.id)
  return []
}
