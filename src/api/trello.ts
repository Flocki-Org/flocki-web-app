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

export type TrelloBoardMapping = {
  id: string
  connectionId: string
  ministryId: number
  trelloBoardId: string
  trelloBoardName: string | null
  trelloOrganizationId: string | null
  direction: TrelloDirection
  mappingRevision: number
  status: string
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
  if (!connection) return { kind: 'ok', message: 'Trello is not connected.' }
  if (connection.status === 'pending') return { kind: 'configuration', message: 'Trello authorisation is not finished. Complete consent, then refresh this page.' }
  if (connection.status === 'reauthorisation_required') {
    return { kind: 'configuration', message: connection.lastError || 'Reauthorise Trello to restore access.' }
  }
  if (connection.status === 'degraded' || connection.lastError) {
    const message = connection.lastError || 'Trello needs attention.'
    const operational = /unavailable|timeout|temporar|retry|network|refresh failed/i.test(message)
    return { kind: operational ? 'operational' : 'configuration', message }
  }
  if (connection.status === 'paused') return { kind: 'ok', message: 'Trello is connected and paused.' }
  if (connection.status === 'disconnected') return { kind: 'ok', message: 'Trello is disconnected.' }
  if (connection.status === 'connected') return { kind: 'ok', message: 'Trello is connected.' }
  return { kind: 'unknown', message: 'Trello status is unavailable.' }
}

export function connectionLabel(connection: TrelloConnection) {
  if (connection.status === 'reauthorisation_required') return 'Reconnect required'
  if (connection.status === 'degraded') return 'Needs attention'
  if (connection.status === 'paused') return 'Paused'
  if (connection.status === 'pending') return 'Authorising'
  if (connection.status === 'connected') return 'Connected'
  if (connection.status === 'disconnected') return 'Disconnected'
  return connection.status
}

export function connectionTone(connection: TrelloConnection) {
  if (connection.status === 'connected') return 'success'
  if (connection.status === 'paused' || connection.status === 'pending' || connection.status === 'degraded' || connection.status === 'reauthorisation_required') {
    return 'warning'
  }
  return 'neutral'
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
  updateMapping: (mappingId: string, direction: TrelloDirection) =>
    axios.put<TrelloBoardMapping>(`${mappingPath}/${mappingId}`, { direction }).then(r => r.data),
  deleteMapping: (mappingId: string) =>
    axios.delete<{ id: string; status: string }>(`${mappingPath}/${mappingId}`).then(r => r.data),
  saveColumns: (mappingId: string, mappingRevision: number, mappings: ColumnMappingPayload[]) =>
    axios.put<TrelloMappingWorkspace>(`${mappingPath}/${mappingId}/columns`, { mappingRevision, mappings }).then(r => r.data),
}
