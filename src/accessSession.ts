import { setLanguage, loginLanguage, churchLanguage } from './i18n'
import { shallowRef } from 'vue'
import { axios } from '@/axios'
import { clearProfileAvatarCache } from '@/profileAvatarCache'

type Grant = { permission: string; scope: string }
export type AccessIdentity = {
  uiLocale?: string | null
  effectiveLocale?: string
  user: { id: number; firstName: string; lastName: string; email: string; mobileNumber?: string | null; personId?: number | null }
  person?: { id: number; firstName?: string; lastName?: string } | null
  grants: Grant[]
  roles: { id: number; name: string; key: string }[]
  superadmin: boolean
  canRecordAttendance?: boolean
  ledStudyIds?: number[]
  ledMinistryIds?: number[]
  administeredGroupIds?: number[]
  managedGroupIds?: number[]
  coordinatedGroupIds?: number[]
  rosterMinistryIds?: number[]
  avatarVersion?: string | null
  avatarCacheScope?: string | null
}
export const accessIdentity = shallowRef<AccessIdentity | null>(null)
let refreshedAt = 0
let revision = 0
let inflight: { revision: number; promise: Promise<void> } | null = null

export function setAccessIdentity(identity: AccessIdentity | null) {
  revision++
  const previous = accessIdentity.value
  const next = identity?.user?.id ? identity : null
  if (!next?.avatarVersion || (previous && (previous.user.id !== next.user.id || previous.avatarVersion !== next.avatarVersion || previous.avatarCacheScope !== next.avatarCacheScope))) {
    clearProfileAvatarCache()
  }
  accessIdentity.value = next
  void setLanguage(next ? next.effectiveLocale || next.uiLocale || churchLanguage.value : loginLanguage())
  refreshedAt = Date.now()
}

export function hasPermission(permission: string, scope = 'global') {
  const identity = accessIdentity.value
  return Boolean(identity?.superadmin || identity?.grants?.some(grant =>
    grant.permission === permission && (grant.scope === 'global' || grant.scope === scope)))
}

export function hasAnyScope(permission: string) {
  return Boolean(accessIdentity.value?.superadmin || accessIdentity.value?.grants?.some(grant => grant.permission === permission))
}

export function refreshAccessIdentity(force = false): Promise<void> {
  if (!accessIdentity.value || (!force && Date.now() - refreshedAt < 15_000)) return Promise.resolve()
  if (inflight?.revision === revision) return inflight.promise
  const requested = revision
  const promise = axios.get<AccessIdentity>('/auth/me').then(({ data }) => {
    if (requested === revision) setAccessIdentity(data)
  }).catch(error => {
    if (error?.response?.status === 401 && requested === revision) setAccessIdentity(null)
  }).finally(() => {
    if (inflight?.promise === promise) inflight = null
  })
  inflight = { revision: requested, promise }
  return promise
}

const routePermissions: Record<string, string[]> = {
  reports: ["reports.view"],
  'flow-settings': ['people_flows.manage'], 'people-flows': ['people_flows.view', 'people_flows.manage'],
  'people-settings': ['people.edit'], people: ['people.view'], person: ['people.view'],
  households: ['households.view'], household: ['households.view'],
  groups: ['groups.view'], group: ['groups.view'], ministries: ['departments.view'], ministry: ['departments.view'],
  sermons: ['sermons.view'], 'sermon-new': ['sermons.create'], 'sermon-detail': ['sermons.view'],
  'sermon-edit': ['sermons.edit', 'sermons.private_edit'],
  events: ['events.view', 'services.view'], 'event-list': ['events.view', 'services.view'],
  'event-types': ['events.view'],
  'event-occurrence': ['events.view', 'services.view'], services: ['services.view'], 'service-plan': ['services.view'],
  'new-service-plan': ['events.create'],
  'service-template': ['service_templates.view'], 'named-service-templates': ['service_templates.view'],
  'named-service-template': ['service_templates.view'], 'new-service-template': ['service_templates.create'],
  songs: ['songs.view'], song: ['songs.view'], 'ccli-report': ['song_usage.export'],
  'song-booklet-builder': ['song_sheets.view'],
  'church-settings': ['church.view'],
  'venue-settings': ['church.view', 'church.edit'],
  'users-and-access': ['users.view', 'users.invite', 'roles.view', 'roles.assign', 'audit.view'],
  giving: [], website: ['website.edit'],
}

export function canOpenRoute(name: unknown): boolean {
  if (name === 'people-settings') return accessIdentity.value?.superadmin === true
  if (name === 'ministry-leadership') return hasPermission('departments.view') || Boolean(accessIdentity.value?.coordinatedGroupIds?.length)
  if (name === 'attendance') return !!(accessIdentity.value?.canRecordAttendance || accessIdentity.value?.superadmin || accessIdentity.value?.ledStudyIds?.length || hasPermission('events.create'))
  if (name === 'my-tasks') return Boolean(accessIdentity.value?.user.id)
  if (name === 'ministry-rosters' || name === 'bible-reading') return hasPermission('departments.view') || hasPermission('departments.edit') || Boolean(accessIdentity.value?.ledMinistryIds?.length || accessIdentity.value?.rosterMinistryIds?.length)

  if (name === 'people-address-map') return hasPermission('addresses.view')
  if (name === 'ministry-groups') return canOpenRoute('groups')
  if (name === 'ministry-events') return hasPermission('events.view') || hasPermission('services.view') || hasPermission('departments.view')
  if (name === 'member-maps' || name === 'ministry-address-map') {
    return hasPermission('addresses.view') || hasPermission('departments.view') || Boolean(accessIdentity.value?.ledStudyIds?.length)
  }
  if ((name === 'group' || name === 'groups') && (accessIdentity.value?.ledStudyIds?.length || accessIdentity.value?.managedGroupIds?.length || accessIdentity.value?.coordinatedGroupIds?.length || accessIdentity.value?.administeredGroupIds?.length)) return true
  if (typeof name !== 'string' || !(name in routePermissions)) return true
  return accessIdentity.value?.superadmin === true || routePermissions[name].some(hasAnyScope)
}
