export interface SongClassification {
  themes: string[]
  tags: string[]
  scriptureReferences: string[]
}

export const classificationFields = [
  { key: 'themes', label: 'Themes', example: 'Grace alone\nResurrection' },
  { key: 'tags', label: 'Tags', example: 'Easter\nCommunion' },
  { key: 'scriptureReferences', label: 'Scripture', example: 'Romans 8:1\nJohn 10:27-29' },
] as const

export function classificationPreview(song: Partial<SongClassification>) {
  return [...new Set(classificationFields.flatMap(({ key }) => song[key] ?? []))]
}

export function parseClassificationLines(value: string) {
  return value.split(/\r?\n/).map(entry => entry.trim()).filter(Boolean)
}
