import type { AxiosInstance } from 'axios'
import type { PlanItem } from '@/api/events'
import { sameSheetKey, sheetPath, type SheetType, type SongSheet } from './songSheets'

export type BookletEntry = { id?: number | null; title: string; key?: string | null }
export const bookletEntries = (items: PlanItem[]): BookletEntry[] => items
  .filter(item => item.itemType === 'song')
  .map(item => ({ id: item.songId, title: item.songName || item.title || 'Song to be chosen', key: item.songKey }))

export function selectBookletSheet(sheets: SongSheet[], type: SheetType, key?: string | null) {
  const matching = sheets.filter(s => s.type === type)
  return matching.find(s => sameSheetKey(s.sheetKey, key))
    ?? ((!key || type === 'LYRICS') && matching.length === 1 ? matching[0] : undefined)
}

export async function gatherBookletSheets(axios: AxiosInstance, entries: BookletEntry[], type: SheetType, signal: AbortSignal) {
  if (!entries.length || entries.length > 40) throw new Error('Choose between 1 and 40 songs.')
  const missing: string[] = []
  const files: ArrayBuffer[] = []
  const entriesById = new Map<number, { songKey?: string; sheets?: SongSheet[] }>()
  const cachedPdfs = new Map<string, ArrayBuffer>()
  let bytes = 0
  for (const [index, entry] of entries.entries()) {
    signal.throwIfAborted()
    if (!entry.id) { missing.push(`${index + 1}. ${entry.title} (no library song)`); continue }
    let song = entriesById.get(entry.id)
    if (!song) {
      const response = await axios.get<{ songKey?: string; sheets?: SongSheet[] }>(`/song/${entry.id}`, { signal })
      song = response.data
      entriesById.set(entry.id, song)
    }
    const key = entry.key || song.songKey
    const sheet = selectBookletSheet(song.sheets ?? [], type, key)
    if (!sheet) { missing.push(`${index + 1}. ${entry.title}${key && type !== 'LYRICS' ? ` (${key})` : ''}`); continue }
    const path = sheetPath(entry.id, sheet)
    let pdf = cachedPdfs.get(path)
    if (!pdf) {
      const { data } = await axios.get<ArrayBuffer>(path, { responseType: 'arraybuffer', signal })
      pdf = data
      if (new TextDecoder().decode(pdf.slice(0, 5)) !== '%PDF-') throw new Error('One of the song sheets is not a readable PDF.')
      cachedPdfs.set(path, pdf)
    }
    bytes += pdf.byteLength
    if (bytes > 50 * 1024 * 1024) throw new Error('The selected sheets exceed 50 MB. Choose fewer songs.')
    files.push(pdf)
  }
  return { files, missing }
}
