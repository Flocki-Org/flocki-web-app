import { tr } from '@/i18n'
export interface SongClassification {
  themes: string[]
  tags: string[]
  scriptureReferences: string[]
  labelReasons?: SongLabelReason[]
}

export const classificationFields = [
  { key: 'themes', kind: 'themes', get label() { return tr('Themes') }, example: 'e.g. Substitutionary Atonement' },
  { key: 'tags', kind: 'tags', get label() { return tr('Planning tags') }, example: 'e.g. Easter' },
  { key: 'scriptureReferences', kind: 'scripture_references', get label() { return tr('Scripture') }, example: 'e.g. John 10:27-29' },
] as const

export function classificationPreview(song: Partial<SongClassification>) {
  return [...new Set(classificationFields.flatMap(({ key }) => song[key] ?? []))]
}

export type SongLabelKind = 'themes' | 'tags' | 'scripture_references'
export type ScriptureConnection = 'direct_quote' | 'clear_allusion'
export interface SongLabelReason {
  kind: SongLabelKind
  label: string
  reason: string
  connection?: ScriptureConnection | null
  needsReview: boolean
}

export function labelIdentity(kind: SongLabelKind, label: string) {
  const value = label.trim().replace(/\s+/g, ' ').toLowerCase()
  return kind + '|' + (kind === 'scripture_references'
    ? value.replace(/[–—]/g, '-').replace(/\s*([-:])\s*/g, '$1') : value)
}

export const songLabelCategories: Record<SongLabelKind, string> = {
  themes: 'Theme',
  tags: 'Planning tag',
  scripture_references: 'Scripture',
}

export function parseSongLabel(kind: unknown, label: unknown): { kind: SongLabelKind; label: string } | null {
  if (kind !== 'themes' && kind !== 'tags' && kind !== 'scripture_references') return null
  if (typeof label !== 'string' || !label.trim() || label.trim().length > 100) return null
  return { kind, label: label.trim() }
}

export function songLabelRoute(kind: SongLabelKind, label: string, page = 1) {
  return {
    name: 'song-label-results',
    query: { kind, label, page: page > 1 ? String(page) : undefined },
  }
}
