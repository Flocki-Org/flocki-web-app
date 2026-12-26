export type TrelloDirection = 'bidirectional' | 'import_only' | 'export_only'

export type TrelloListOption = {
  id: string
  name: string | null
  closed: boolean
  position?: number | null
}

export type LocalColumnOption = {
  id: number
  name: string
  marksCompleted: boolean
  position?: number
}

export type ColumnMappingDraft = {
  trelloListId: string
  localColumnId: number | null
  inboundEnabled: boolean
  outboundEnabled: boolean
  defaultOutbound: boolean
}

export type ColumnMappingPayload = {
  localColumnId: number
  trelloListId: string
  inboundEnabled: boolean
  outboundEnabled: boolean
  defaultOutbound: boolean
}

export const DIRECTION_LABELS: Record<TrelloDirection, string> = {
  bidirectional: 'Bidirectional',
  import_only: 'Import only',
  export_only: 'Export only',
}

export function allowsInbound(direction: TrelloDirection) {
  return direction !== 'export_only'
}

export function allowsOutbound(direction: TrelloDirection) {
  return direction !== 'import_only'
}

export function emptyDraft(listId: string, direction: TrelloDirection): ColumnMappingDraft {
  return {
    trelloListId: listId,
    localColumnId: null,
    inboundEnabled: allowsInbound(direction),
    outboundEnabled: false,
    defaultOutbound: false,
  }
}

export function draftsFromSaved(
  lists: TrelloListOption[],
  saved: ColumnMappingPayload[],
  direction: TrelloDirection,
): ColumnMappingDraft[] {
  const byList = new Map(saved.map(item => [item.trelloListId, item]))
  return lists.map(list => {
    const current = byList.get(list.id)
    if (!current) return emptyDraft(list.id, direction)
    return {
      trelloListId: list.id,
      localColumnId: current.localColumnId,
      inboundEnabled: current.inboundEnabled,
      outboundEnabled: current.outboundEnabled,
      defaultOutbound: current.defaultOutbound,
    }
  })
}

export function payloadFromDrafts(drafts: ColumnMappingDraft[]): ColumnMappingPayload[] {
  return drafts
    .filter((draft): draft is ColumnMappingDraft & { localColumnId: number } => draft.localColumnId != null)
    .map(draft => ({
      localColumnId: draft.localColumnId,
      trelloListId: draft.trelloListId,
      inboundEnabled: draft.inboundEnabled,
      outboundEnabled: draft.outboundEnabled,
      defaultOutbound: draft.defaultOutbound,
    }))
}

export function applyNameSuggestion(
  drafts: ColumnMappingDraft[],
  suggestion: { localColumnId: number; trelloListId: string },
  direction: TrelloDirection,
): ColumnMappingDraft[] {
  return drafts.map(draft => {
    if (draft.trelloListId !== suggestion.trelloListId) return draft
    const inboundEnabled = allowsInbound(direction)
    return {
      ...draft,
      localColumnId: suggestion.localColumnId,
      inboundEnabled,
      outboundEnabled: false,
      defaultOutbound: false,
    }
  })
}

export function setDraftColumn(
  drafts: ColumnMappingDraft[],
  listId: string,
  columnId: number | null,
  direction: TrelloDirection,
): ColumnMappingDraft[] {
  return drafts.map(draft => {
    if (draft.trelloListId !== listId) return draft
    if (columnId == null) return emptyDraft(listId, direction)
    return {
      ...draft,
      localColumnId: columnId,
      inboundEnabled: allowsInbound(direction),
      outboundEnabled: draft.localColumnId === columnId ? draft.outboundEnabled : false,
      defaultOutbound: draft.localColumnId === columnId ? draft.defaultOutbound : false,
    }
  })
}

export function setDraftOutbound(
  drafts: ColumnMappingDraft[],
  listId: string,
  outbound: boolean,
): ColumnMappingDraft[] {
  const target = drafts.find(draft => draft.trelloListId === listId)
  if (!target || target.localColumnId == null) return drafts
  const columnId = target.localColumnId
  const othersHaveDefault = drafts.some(draft =>
    draft.trelloListId !== listId && draft.localColumnId === columnId && draft.defaultOutbound)
  return drafts.map(draft => {
    if (draft.trelloListId !== listId) return draft
    return {
      ...draft,
      outboundEnabled: outbound,
      defaultOutbound: outbound ? (draft.defaultOutbound || !othersHaveDefault) : false,
    }
  })
}

export function setDraftDefault(drafts: ColumnMappingDraft[], listId: string): ColumnMappingDraft[] {
  const target = drafts.find(draft => draft.trelloListId === listId)
  if (!target || target.localColumnId == null) return drafts
  const columnId = target.localColumnId
  return drafts.map(draft => {
    if (draft.localColumnId !== columnId) return draft
    if (draft.trelloListId === listId) {
      return { ...draft, outboundEnabled: true, defaultOutbound: true }
    }
    return { ...draft, defaultOutbound: false }
  })
}

export function validateColumnMappings(
  direction: TrelloDirection,
  drafts: ColumnMappingDraft[],
  lists: TrelloListOption[],
  columns: LocalColumnOption[],
): string | null {
  const listsById = new Map(lists.map(list => [list.id, list]))
  const columnsById = new Map(columns.map(column => [column.id, column]))
  const inboundLists = new Set<string>()
  const defaults = new Map<number, string>()
  const outboundColumns = new Set<number>()
  const mapped = payloadFromDrafts(drafts)

  for (const item of mapped) {
    const list = listsById.get(item.trelloListId)
    const column = columnsById.get(item.localColumnId)
    if (!list) return 'Choose a list on the mapped Trello board'
    if (!column) return 'Choose a column on this ministry board'
    if (direction === 'import_only' && (item.outboundEnabled || item.defaultOutbound)) {
      return 'Import-only mappings cannot write to Trello'
    }
    if (direction === 'export_only' && item.inboundEnabled) {
      return 'Export-only mappings cannot import from Trello'
    }
    if (item.inboundEnabled) {
      if (inboundLists.has(item.trelloListId)) return 'Each Trello list can map inbound to only one column'
      inboundLists.add(item.trelloListId)
    }
    if (item.defaultOutbound && !item.outboundEnabled) {
      return 'A default outbound list must be outbound-enabled'
    }
    if (item.outboundEnabled) {
      if (list.closed) return 'Choose an open Trello list for outbound writes'
      outboundColumns.add(item.localColumnId)
      if (item.defaultOutbound) {
        if (defaults.has(item.localColumnId)) return 'Each outbound column needs exactly one default list'
        defaults.set(item.localColumnId, item.trelloListId)
      }
    }
  }

  const missingDefaults = [...outboundColumns].filter(columnId => !defaults.has(columnId))
  if (missingDefaults.length) return 'Each outbound column needs exactly one default list'

  if (direction === 'bidirectional' || direction === 'export_only') {
    const completed = columns.filter(column => column.marksCompleted).map(column => column.id)
    if (completed.length && !mapped.some(item => completed.includes(item.localColumnId) && item.defaultOutbound)) {
      return 'Map a default outbound list for a completed column'
    }
  }

  return null
}
