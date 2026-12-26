import type { TrelloBaseline, TrelloInitialMode, TrelloPreview, TrelloPreviewDecision } from '@/api/trello'

export const INITIAL_MODE_LABELS: Record<TrelloInitialMode, string> = {
  map: 'Map existing cards and tasks',
  import: 'Import Trello cards',
  export: 'Export Flocki tasks',
  new_only: 'Sync new tasks only',
}

export const BASELINE_LABELS: Record<TrelloBaseline, string> = {
  trello: 'Trello',
  flocki: 'Flocki',
}

export function allowedModes(direction: string): TrelloInitialMode[] {
  if (direction === 'import_only') return ['map', 'import', 'new_only']
  if (direction === 'export_only') return ['map', 'export', 'new_only']
  return ['map', 'import', 'export', 'new_only']
}

export function defaultBaseline(direction: string): TrelloBaseline {
  return direction === 'export_only' ? 'flocki' : 'trello'
}

export function upsertDecision(decisions: TrelloPreviewDecision[], next: TrelloPreviewDecision): TrelloPreviewDecision[] {
  const without = decisions.filter(item => {
    if (next.trelloCardId) return item.trelloCardId !== next.trelloCardId
    if (next.localTaskId != null) return !(item.localTaskId === next.localTaskId && !item.trelloCardId)
    return true
  })
  return [...without, next]
}

export function decisionForCard(decisions: TrelloPreviewDecision[], trelloCardId: string) {
  return decisions.find(item => item.trelloCardId === trelloCardId) || null
}

export function unresolvedDuplicates(preview: TrelloPreview, decisions: TrelloPreviewDecision[]) {
  return preview.duplicates.filter(item => {
    if (item.autoLink) return false
    const decision = decisionForCard(decisions, item.trelloCardId)
    return !decision || (decision.action === 'link' && !decision.localTaskId)
  })
}

export function previewReadyToActivate(preview: TrelloPreview | null, decisions: TrelloPreviewDecision[], confirmed: boolean) {
  if (!preview || !confirmed) return false
  return unresolvedDuplicates(preview, decisions).length === 0
}
