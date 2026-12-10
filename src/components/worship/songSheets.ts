export const sheetTypes = ['LYRICS', 'GUITAR', 'LEAD', 'PIANO'] as const
export type SheetType = typeof sheetTypes[number]

export const sheetTypeLabels: Record<SheetType, string> = {
  LYRICS: 'Lyrics',
  GUITAR: 'Guitar',
  LEAD: 'Lead',
  PIANO: 'Piano',
}

export interface SongSheet {
  id: number
  type: SheetType
  sheetKey: string
  mediaItem?: { id: number; filename?: string | null } | null
}

export function sameSheetKey(a?: string | null, b?: string | null) {
  const normalize = (value?: string | null) => value?.trim().replaceAll('♯', '#').replaceAll('♭', 'b').toLowerCase()
  return Boolean(a?.trim() && b?.trim() && normalize(a) === normalize(b))
}

export function groupSongSheets(sheets: SongSheet[], defaultKey?: string | null) {
  return sheetTypes.flatMap(type => {
    const files = sheets.filter(sheet => sheet.type === type)
    if (!files.length) return []
    const preferred = files.find(sheet => sameSheetKey(sheet.sheetKey, defaultKey))
    return [{ type, preferred, others: files.filter(sheet => sheet !== preferred) }]
  })
}

export function sheetPath(songId: number, sheet: SongSheet) {
  return ['/song_sheet', songId, sheet.type, encodeURIComponent(sheet.sheetKey)].join('/')
}
