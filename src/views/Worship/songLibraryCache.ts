import type { SongClassification } from './songClassification'

export interface LibrarySong extends Partial<SongClassification> {
  id: number
  name: string
  code?: string | null
  songKey?: string | null
  ccliNumber?: string | null
  secondaryName?: string | null
}

export interface LibraryUsage {
  songId: number
  lastUsed: string | null
  nextScheduled?: string | null
  timesUsedLast3Months: number
}

interface Snapshot {
  key: string
  songs: LibrarySong[]
  usage: Partial<Record<number, LibraryUsage>>
  page: number
  pages: number
  dirty?: boolean
  usagePending?: Promise<Partial<Record<number, LibraryUsage>>>
}

let current: Snapshot | undefined
let scroll: { left: number; top: number } | undefined

export function getLibrarySnapshot(key: string) {
  return current?.key === key ? current : undefined
}

export function setLibrarySnapshot(snapshot: Snapshot) {
  current = snapshot
}

export function settleLibraryUsage(key: string, pending: NonNullable<Snapshot['usagePending']>, usage: Snapshot['usage']) {
  if (current?.key === key && current.usagePending === pending) {
    current = { ...current, usage, usagePending: undefined }
  }
}

export function updateCachedSong(song: LibrarySong, created = false) {
  if (!current) return
  current = {
    ...current,
    songs: current.songs.map(row => row.id === song.id ? { ...row, ...song } : row),
    dirty: created || current.dirty || current.songs.some(row => row.id === song.id),
  }
}

export function saveLibraryScroll() {
  scroll = { left: window.scrollX, top: window.scrollY }
}

export function takeLibraryScroll() {
  const position = scroll
  scroll = undefined
  return position
}

export function clearLibrarySnapshot() {
  current = undefined
  scroll = undefined
}
