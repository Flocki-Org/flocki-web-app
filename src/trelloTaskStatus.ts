export const TRELLO_TASK_STATUSES = ['synced', 'pending', 'conflict', 'failed', 'outside_scope'] as const
export type TrelloTaskStatus = typeof TRELLO_TASK_STATUSES[number]

export type TrelloTaskLink = {
  status: TrelloTaskStatus
  url?: string | null
}

export const TRELLO_STATUS_LABELS: Record<TrelloTaskStatus, string> = {
  synced: 'Synced with Trello',
  pending: 'Trello sync pending',
  conflict: 'Trello conflict',
  failed: 'Trello sync failed',
  outside_scope: 'Outside Trello scope',
}

export function isTrelloTaskStatus(value: unknown): value is TrelloTaskStatus {
  return typeof value === 'string' && (TRELLO_TASK_STATUSES as readonly string[]).includes(value)
}

export function trelloTaskLink(value: unknown): TrelloTaskLink | null {
  if (!value || typeof value !== 'object') return null
  const status = (value as { status?: unknown }).status
  if (!isTrelloTaskStatus(status)) return null
  const url = trelloCardUrl((value as { url?: unknown }).url)
  return url ? { status, url } : { status }
}

export function trelloCardUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.hostname !== 'trello.com' || !url.pathname.startsWith('/c/') || url.pathname.length <= 3) {
      return null
    }
    return url.toString()
  } catch {
    return null
  }
}

export function trelloStatusLabel(status: TrelloTaskStatus) {
  return TRELLO_STATUS_LABELS[status]
}
