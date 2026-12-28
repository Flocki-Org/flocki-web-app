import { tr } from '@/i18n'
import { axios } from '@/axios'
import type { ColumnMappingPayload, LocalColumnOption, TrelloDirection, TrelloListOption } from '@/trelloMapping'

export type TrelloConnectionStatus =
  | 'pending'
  | 'connected'
  | 'degraded'
  | 'reauthorisation_required'
  | 'paused'
  | 'disconnected'

export type TrelloConnection = {
  id: string | null
  status: TrelloConnectionStatus
  manage: boolean
  memberId: string | null
  username: string | null
  displayName: string | null
  scopes: string[]
  accessExpiresAt: string | null
  refreshExpiresAt: string | null
  lastError: string | null
  paused: boolean
  createdAt?: string | null
  updatedAt?: string | null
}

export type TrelloStatus = {
  configured: boolean
  manage: boolean
  connections: TrelloConnection[]
}

export type TrelloAuthorisation = {
  url: string
  connectionId: string
  expiresIn: number
  status: TrelloConnectionStatus
}

export type TrelloBoard = {
  id: string
  name: string | null
  closed: boolean
  organizationId: string | null
  organizationName: string | null
  url: string | null
}

export type TrelloWorkspace = {
  id: string
  name: string | null
  boards: string[]
}

export type TrelloConflictPolicy = 'manual' | 'prefer_flocki' | 'prefer_trello'
export type TrelloMappingStatus = 'draft' | 'importing' | 'active' | 'paused' | 'unlinked' | string
export type TrelloInitialMode = 'import' | 'export' | 'map' | 'new_only'
export type TrelloBaseline = 'trello' | 'flocki'
export type TrelloPreviewAction = 'link' | 'keep_both' | 'exclude'
export type TrelloConflictChoice = 'local' | 'external'

export type TrelloBoardMapping = {
  id: string
  connectionId: string
  ministryId: number
  trelloBoardId: string
  trelloBoardName: string | null
  trelloOrganizationId: string | null
  direction: TrelloDirection
  conflictPolicy?: TrelloConflictPolicy | string | null
  mappingRevision: number
  status: TrelloMappingStatus
  initialMode?: TrelloInitialMode | string | null
  activationCutoff?: string | null
  columns: Array<ColumnMappingPayload & { id: number }>
}

export type TrelloMappingSuggestion = {
  localColumnId: number
  trelloListId: string
  reason: string
}

export type TrelloMappingWorkspace = TrelloBoardMapping & {
  localColumns: LocalColumnOption[]
  trelloLists: TrelloListOption[]
  unmappedLists: TrelloListOption[]
  unmappedColumns: Array<Pick<LocalColumnOption, 'id' | 'name' | 'marksCompleted'>>
  suggestions: TrelloMappingSuggestion[]
}

export type TrelloPersonOption = { id: number; name: string }
export type TrelloMemberOption = { id: string; username: string | null; fullName: string | null }
export type TrelloMemberMapping = { personId: number; trelloMemberId: string }
export type TrelloMemberWorkspace = {
  mappingId: string
  people: TrelloPersonOption[]
  members: TrelloMemberOption[]
  mappings: TrelloMemberMapping[]
  suggestions: unknown[]
  unmappedPeople: TrelloPersonOption[]
  unmappedMembers: TrelloMemberOption[]
}

export type TrelloPreviewDecision = {
  trelloCardId?: string | null
  localTaskId?: number | null
  action: TrelloPreviewAction
  baseline?: TrelloBaseline | null
}

export type TrelloPreviewCreation = {
  side: 'flocki' | 'trello' | string
  trelloCardId?: string
  localTaskId?: number
  title?: string | null
  action: string
}

export type TrelloPreviewUpdate = {
  trelloCardId: string
  localTaskId?: number
  action: string
  baseline?: string
}

export type TrelloPreviewDuplicate = {
  trelloCardId: string
  title: string | null
  localTaskIds: number[]
  localTasks?: Array<{ id: number; title: string; column?: string | null; dueOn?: string | null }>
  autoLink: boolean
}

export type TrelloPreviewExclusion = {
  trelloCardId?: string
  localTaskId?: number
  reason: string
}

export type TrelloPreview = {
  previewId: string
  mode: TrelloInitialMode | string
  baseline: TrelloBaseline | string
  mappingRevision: number
  creations: TrelloPreviewCreation[]
  updates: TrelloPreviewUpdate[]
  duplicates: TrelloPreviewDuplicate[]
  exclusions: TrelloPreviewExclusion[]
  privacy: string[]
  decisions: { baseline: string; items: TrelloPreviewDecision[] }
  fingerprint: string
  remoteCardIds: string[]
  job?: TrelloSyncJob
}

export type TrelloSyncJob = {
  id: string
  mappingId: string
  kind: string
  mode: string | null
  status: string
  mappingRevision: number | null
  previewFingerprint: string | null
  progress: {
    total?: number
    done?: number
    created?: number
    linked?: number
    excluded?: number
    updated?: number
    missing?: number
  }
  lastError: string | null
  preview?: TrelloPreview | null
}

export type TrelloConflict = {
  id: string
  taskMappingId: string
  field: string
  baseline: unknown
  localValue: unknown
  externalValue: unknown
  localVersion: number | null
  status: string
}

export type TrelloQueueStatus = {
  outboxPending: number
  inboxPending: number
  outboxDead: number
  inboxDead: number
  oldestOutboxAgeSeconds: number
  oldestInboxAgeSeconds: number
  hasPending: boolean
  counters?: Record<string, unknown>
}

export type TrelloErrorKind = 'configuration' | 'operational' | 'permission' | 'unknown'

export type TrelloErrorInfo = {
  status?: number
  message: string
  kind: TrelloErrorKind
}

const statusPath = '/integrations/trello'
const mappingPath = '/integrations/task-sync/boards'

export function trelloError(error: unknown, fallback = 'Could not complete this Trello request. Try again.'): TrelloErrorInfo {
  const response = (error as { response?: { status?: number; data?: { detail?: unknown } } }).response
  const status = response?.status
  const detail = response?.data?.detail
  let message = fallback

  if (typeof detail === 'string' && detail.trim()) {
    message = detail
  } else if (detail && typeof detail === 'object') {
    const nested = detail as { detail?: unknown }
    if (typeof nested.detail === 'string' && nested.detail.trim()) message = nested.detail
  }

  const kind: TrelloErrorKind =
    status === 401 || status === 403 ? 'permission'
      : status === 503 || /unavailable|could not be reached|try again later|not configured/i.test(message) ? 'operational'
        : status === 409 || status === 422 || /connect|authoris|reauthoris|mapping|board|column|direction|demo/i.test(message)
          ? 'configuration'
          : 'unknown'

  return { status, message, kind }
}

export function classifyTrelloHealth(connection: TrelloConnection | null): { kind: TrelloErrorKind | 'ok'; message: string } {
  if (!connection) return { kind: 'ok', message: tr('Trello is not connected.') }
  if (connection.status === 'pending') return { kind: 'configuration', message: tr('Trello authorisation is not finished. Complete consent, then refresh this page.') }
  if (connection.status === 'reauthorisation_required') {
    return { kind: 'configuration', message: connection.lastError || 'Reauthorise Trello to restore access.' }
  }
  if (connection.status === 'degraded' || connection.lastError) {
    const message = connection.lastError || 'Trello needs attention.'
    const operational = /unavailable|timeout|temporar|retry|network|refresh failed/i.test(message)
    return { kind: operational ? 'operational' : 'configuration', message }
  }
  if (connection.status === 'paused') return { kind: 'ok', message: tr('Trello is connected and paused.') }
  if (connection.status === 'disconnected') return { kind: 'ok', message: tr('Trello is disconnected.') }
  if (connection.status === 'connected') return { kind: 'ok', message: tr('Trello is connected.') }
  return { kind: 'unknown', message: tr('Trello status is unavailable.') }
}

export function connectionLabel(connection: TrelloConnection) {
  if (connection.status === 'reauthorisation_required') return tr('Reconnect required')
  if (connection.status === 'degraded') return tr('Needs attention')
  if (connection.status === 'paused') return tr('Paused')
  if (connection.status === 'pending') return tr('Authorising')
  if (connection.status === 'connected') return tr('Connected')
  if (connection.status === 'disconnected') return tr('Disconnected')
  return connection.status
}

export function connectionTone(connection: TrelloConnection) {
  if (connection.status === 'connected') return 'success'
  if (connection.status === 'paused' || connection.status === 'pending' || connection.status === 'degraded' || connection.status === 'reauthorisation_required') {
    return 'warning'
  }
  return 'neutral'
}

export const MAPPING_STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  importing: 'Importing',
  active: 'Active',
  paused: 'Paused',
  unlinked: 'Unlinked',
}

export const CONFLICT_POLICY_LABELS: Record<string, string> = {
  manual: 'Manual',
  prefer_flocki: 'Prefer Flocki',
  prefer_trello: 'Prefer Trello',
}

export const CONFLICT_FIELD_LABELS: Record<string, string> = {
  title: 'Title',
  description: 'Description',
  due_on: 'Due date',
  dueOn: 'Due date',
  column_id: 'Column',
  columnId: 'Column',
  due_complete: 'Completion',
  dueComplete: 'Completion',
  position: 'Position',
}

export function mappingStatusLabel(status: string) {
  return tr(MAPPING_STATUS_LABELS[status] || status)
}

export function formatConflictValue(value: unknown) {
  if (value == null || value === '') return '—'
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

export function jobIsOpen(job: TrelloSyncJob | null | undefined) {
  return Boolean(job && (job.status === 'pending' || job.status === 'running'))
}

export const trelloApi = {
  status: () => axios.get<TrelloStatus>(statusPath).then(r => r.data),
  authorize: () => axios.post<TrelloAuthorisation>(statusPath + '/authorize').then(r => r.data),
  completeCallback: (code: string, state: string) =>
    axios.get<TrelloConnection>(statusPath + '/callback', { params: { code, state } }).then(r => r.data),
  reauthorise: (connectionId: string) =>
    axios.post<TrelloAuthorisation>(`${statusPath}/connections/${connectionId}/reauthorise`).then(r => r.data),
  refresh: (connectionId: string) =>
    axios.post<TrelloConnection>(`${statusPath}/connections/${connectionId}/refresh`).then(r => r.data),
  revoke: (connectionId: string) =>
    axios.post<TrelloConnection>(`${statusPath}/connections/${connectionId}/revoke`).then(r => r.data),
  pause: (connectionId: string) =>
    axios.post<TrelloConnection>(`${statusPath}/connections/${connectionId}/pause`).then(r => r.data),
  resume: (connectionId: string) =>
    axios.post<TrelloConnection>(`${statusPath}/connections/${connectionId}/resume`).then(r => r.data),
  disconnect: (connectionId: string) =>
    axios.delete<TrelloConnection>(`${statusPath}/connections/${connectionId}`).then(r => r.data),
  boards: (connectionId: string) =>
    axios.get<{ boards: TrelloBoard[]; workspaces: TrelloWorkspace[] }>(`${statusPath}/connections/${connectionId}/boards`).then(r => r.data),
  lists: (connectionId: string, boardId: string) =>
    axios.get<{ board: TrelloBoard; lists: TrelloListOption[] }>(`${statusPath}/connections/${connectionId}/boards/${boardId}/lists`).then(r => r.data),
  mappings: () => axios.get<{ items: TrelloBoardMapping[] }>(mappingPath).then(r => r.data.items ?? []),
  createMapping: (payload: { connectionId: string; ministryId: number; trelloBoardId: string; direction: TrelloDirection }) =>
    axios.post<TrelloBoardMapping>(mappingPath, payload).then(r => r.data),
  mapping: (mappingId: string) => axios.get<TrelloMappingWorkspace>(`${mappingPath}/${mappingId}`).then(r => r.data),
  updateMapping: (mappingId: string, payload: { direction?: TrelloDirection; conflictPolicy?: TrelloConflictPolicy | string }) =>
    axios.put<TrelloBoardMapping>(`${mappingPath}/${mappingId}`, payload).then(r => r.data),
  deleteMapping: (mappingId: string) =>
    axios.delete<{ id: string; status: string }>(`${mappingPath}/${mappingId}`).then(r => r.data),
  saveColumns: (mappingId: string, mappingRevision: number, mappings: ColumnMappingPayload[]) =>
    axios.put<TrelloMappingWorkspace>(`${mappingPath}/${mappingId}/columns`, { mappingRevision, mappings }).then(r => r.data),
  members: (mappingId: string) =>
    axios.get<TrelloMemberWorkspace>(`${mappingPath}/${mappingId}/members`).then(r => r.data),
  saveMembers: (mappingId: string, mappings: TrelloMemberMapping[]) =>
    axios.put<TrelloMemberWorkspace>(`${mappingPath}/${mappingId}/members`, { mappings }).then(r => r.data),
  preview: (mappingId: string, payload: { mode: TrelloInitialMode | string; baseline?: TrelloBaseline | string; decisions?: TrelloPreviewDecision[] }) =>
    axios.post<TrelloPreview>(`${mappingPath}/${mappingId}/preview`, payload).then(r => r.data),
  activate: (mappingId: string, previewId: string, mappingRevision: number) =>
    axios.post<TrelloSyncJob>(`${mappingPath}/${mappingId}/activate`, { previewId, mappingRevision }).then(r => r.data),
  reconcile: (mappingId: string, full = false) =>
    axios.post<TrelloSyncJob>(`${mappingPath}/${mappingId}/reconcile`, { full }).then(r => r.data),
  pauseMapping: (mappingId: string) =>
    axios.post<TrelloBoardMapping>(`${mappingPath}/${mappingId}/pause`).then(r => r.data),
  resumeMapping: (mappingId: string) =>
    axios.post<TrelloBoardMapping>(`${mappingPath}/${mappingId}/resume`).then(r => r.data),
  job: (jobId: string) =>
    axios.get<TrelloSyncJob>(`/integrations/task-sync/jobs/${jobId}`).then(r => r.data),
  conflicts: (mappingId: string) =>
    axios.get<{ items: TrelloConflict[] }>(`${mappingPath}/${mappingId}/conflicts`).then(r => r.data.items ?? []),
  resolveConflict: (conflictId: string, choice: TrelloConflictChoice) =>
    axios.post<TrelloConflict>(`/integrations/task-sync/conflicts/${conflictId}/resolve`, { choice }).then(r => r.data),
  queueStatus: () =>
    axios.get<TrelloQueueStatus>('/integrations/task-sync/status').then(r => r.data),
}
