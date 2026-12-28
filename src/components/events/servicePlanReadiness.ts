import { tr } from '@/i18n'
import type { PlanItem } from '@/api/events'
import { sameSheetKey, sheetTypeLabels, type SongSheet } from '@/components/worship/songSheets'

export type ReadinessItem = PlanItem & { editorId: number }
export type ReadinessIssue = { id: number; position: number; label: string; message: string }
type ChartSummary = Pick<SongSheet, 'type' | 'sheetKey'> & Partial<Pick<SongSheet, 'mediaItem'>>
export type SongChartDetails = { songKey?: string | null; sheets?: ChartSummary[] | null; projected?: boolean }

const chartTypes = ['GUITAR', 'LEAD', 'PIANO'] as const

export function findPlanGaps(items: ReadinessItem[]): ReadinessIssue[] {
  return items.flatMap((item, index) => {
    const row = { id: item.editorId, position: index + 1 }
    if ((item.itemType === 'reading' || item.itemType === 'call_to_worship_reading' || item.itemType === 'corporate_reading') && !item.personId && !item.personName?.trim() && !item.assignedGroupId) {
      return [{ ...row, label: item.title?.trim() || item.scriptureReference?.trim() || 'Scripture reading', message: 'No reader or group assigned.' }]
    }
    if (item.itemType === 'song' && !item.songId && !item.title?.trim()) {
      return [{ ...row, get label() { return tr('Song to be chosen') }, message: 'No song or title selected.' }]
    }
    return []
  })
}

export function findChartGaps(
  items: ReadinessItem[],
  charts: ReadonlyMap<number, SongChartDetails>,
): ReadinessIssue[] {
  return items.flatMap((item, index) => {
    const details = item.itemType === 'song' && item.songId ? charts.get(item.songId) : undefined
    if (!details) return []
    const key = item.songKey?.trim() || item.songDefaultKey?.trim() || details.songKey?.trim()
    const missing = chartTypes.filter(type => {
      const choices = (details.sheets ?? []).filter(sheet => sheet.type === type && (details.projected || sheet.mediaItem != null))
      // Match booklet behavior: one available chart can be used if no key is specified.
      return key ? choices.filter(sheet => sameSheetKey(sheet.sheetKey, key)).length !== 1 : choices.length !== 1
    })
    if (!missing.length) return []
    return [{
      id: item.editorId,
      position: index + 1,
      label: item.songName?.trim() || item.title?.trim() || 'Library song',
      message: key
        ? `No usable chart in ${key}: ${missing.map(type => sheetTypeLabels[type]).join(', ')}.`
        : `Check the sheets or set a key for: ${missing.map(type => sheetTypeLabels[type]).join(', ')}.`,
    }]
  })
}
