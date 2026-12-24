import { axios } from '@/axios'

export type Scope = 'global' | 'assigned' | 'own' | 'team' | 'ministry' | 'leading' | 'group' | 'led_group'
export type Grant = { permission: string; scope: Scope }
export interface Permission {
  key: string
  entity: string
  action: string
  label: string
  scopes: Scope[]
}
export interface Role {
  id: number
  key: string
  name: string
  description?: string | null
  system: boolean
  grants: Grant[]
}
export interface PersonAccess {
  responsibilities?: { identityLabel?: string | null; ministryKey: string; departmentId: number; ministry: string; position: string; groupId?: number; groupName?: string }[]
  ministrySources?: { roleId: number; departmentId?: number; groupId?: number; ministry?: string; groupName?: string; position: string }[]
  personId: number
  personName?: string | null
  roleIds: number[]
  roles: Role[]
  effectivePermissions: Grant[]
}
export type StandaloneAccess = Omit<PersonAccess, "personId" | "personName"> & { userId: number }
export interface Account {
  id: number
  personId: number | null
  email: string
  firstName?: string | null
  lastName?: string | null
  enabled: boolean
  setupRequired?: boolean
  pendingInvite?: { id: number; expiresAt: string } | null
}
export interface LinkResult {
  token: string
  expiresAt: string
  inviteId: number
  url?: string | null
}
export interface AccessAudit {
  id: number
  entityType: string
  entityId: number
  action: string
  actorUserId?: number | null
  summary?: Record<string, unknown> | null
  createdAt: string
}
export type RoleInput = Pick<Role, 'name' | 'description' | 'grants'>

export const scopes: Record<Scope, string> = {
  global: 'Church-wide',
  ministry: 'Granting ministry only',
  leading: 'Services led',
  group: 'Group',
  led_group: 'Group led only',
  assigned: 'Assigned records',
  own: 'Own records',
  team: 'Team records',
}

const entityNames: Record<string, string> = {
  access: 'Access management',
  addresses: 'Addresses',
  audit: 'Audit history',
  church: 'Church settings',
  custom_fields: 'Custom fields',
  dashboard: 'Dashboard',
  departments: 'Ministries',
  events: 'Events and calendar',
  groups: 'Groups',
  households: 'Households',
  media: 'Media',
  people: 'People',
  roles: 'Roles',
  sermon_series: 'Sermon series',
  sermons: 'Sermons',
  service_plans: 'Service plans',
  service_templates: 'Service templates',
  services: 'Services and planning',
  song_sheets: 'Song sheets',
  songs: 'Song library',
  templates: 'Service templates',
  users: 'User accounts',
}

export const entityLabel = (entity: string) =>
  entityNames[entity] ?? entity.replace(/[_-]/g, ' ').replace(/^./, char => char.toUpperCase())

export function groupedPermissions(permissions: Permission[]) {
  const groups = new Map<string, Permission[]>()
  for (const permission of permissions) {
    const group = groups.get(permission.entity) ?? []
    group.push(permission)
    groups.set(permission.entity, group)
  }
  return Array.from(groups.entries()).sort(([a], [b]) => entityLabel(a).localeCompare(entityLabel(b)))
}

export const superadmin = (role: Role) => role.system && role.key.toLowerCase().replaceAll('-', '_') === 'superadmin'
export const accountName = (account: Account) => [account.firstName, account.lastName].filter(Boolean).join(' ') || account.email
export const accountStatus = (account: Account) => {
  if (account.pendingInvite) {
    return Date.parse(account.pendingInvite.expiresAt) <= Date.now() ? 'Invite expired' : 'Invited'
  }
  if (account.enabled) return 'Active'
  return account.setupRequired === true ? 'Not invited' : 'Disabled'
}

export function buildAccessLink(token: string, base: string, reset = false) {
  const url = new URL('accept-invite', base.endsWith('/') ? base : base + '/')
  const hash = new URLSearchParams({ token })
  if (reset) hash.set('mode', 'reset')
  url.hash = hash.toString()
  return url.toString()
}

export function accessLinkParams(fragment: string) {
  const params = new URLSearchParams(fragment.replace(/^#/, ''))
  return { token: params.get('token') ?? '', reset: params.get('mode') === 'reset' }
}

export function accessError(error: unknown, fallback: string) {
  const detail = (error as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  return typeof detail === 'string' ? detail : fallback
}

export const accessApi = {
  audit: () => axios.get<AccessAudit[]>('/access/audit', { params: { limit: 50 } }).then(r => r.data),
  accounts: () => axios.get<Account[]>('/access/accounts').then(r => r.data),
  roles: () => axios.get<Role[]>('/access/roles').then(r => r.data),
  permissions: () => axios.get<Permission[]>('/access/permissions').then(r => r.data),
  saveRole: (body: RoleInput, id?: number) =>
    (id == null ? axios.post<Role>('/access/roles', body) : axios.put<Role>(`/access/roles/${id}`, body)).then(r => r.data),
  deleteRole: (id: number) => axios.delete(`/access/roles/${id}`),
  person: (id: number) => axios.get<PersonAccess>(`/access/people/${id}/roles`).then(r => r.data),
  savePerson: (id: number, roleIds: number[]) =>
    axios.put<PersonAccess>(`/access/people/${id}/roles`, { roleIds }).then(r => r.data),
  invite: (personId: number, email: string) => axios.post<LinkResult>('/access/invites', { personId, email }).then(r => r.data),
  inviteStandalone: (email: string, firstName: string, lastName: string) =>
    axios.post<LinkResult>('/access/standalone-invites', { email, firstName, lastName }).then(r => r.data),
  accountRoles: (id: number) => axios.get<StandaloneAccess>(`/access/accounts/${id}/roles`).then(r => r.data),
  saveAccountRoles: (id: number, roleIds: number[]) =>
    axios.put<StandaloneAccess>(`/access/accounts/${id}/roles`, { roleIds }).then(r => r.data),
  resend: (id: number) => axios.post<LinkResult>(`/access/invites/${id}/resend`).then(r => r.data),
  cancel: (id: number) => axios.delete(`/access/invites/${id}`),
  setEnabled: (id: number, enabled: boolean) => axios.patch(`/access/accounts/${id}`, { enabled }),
  archive: (id: number) => axios.delete(`/access/accounts/${id}`),
  revoke: (id: number) => axios.post(`/access/accounts/${id}/revoke-sessions`),
  reset: (id: number) => axios.post<LinkResult>(`/access/accounts/${id}/reset-link`).then(r => r.data),
  redeem: (token: string, password: string) => axios.post('/auth/accept-invite', { token, password }),
}
