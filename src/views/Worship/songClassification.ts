export interface SongClassification {
  themes: string[]
  tags: string[]
  scriptureReferences: string[]
}

export const classificationFields = [
  { key: 'themes', label: 'Themes', example: 'e.g. Substitutionary Atonement' },
  { key: 'tags', label: 'Tags', example: 'e.g. Easter' },
  { key: 'scriptureReferences', label: 'Scripture', example: 'e.g. John 10:27-29' },
] as const

export function classificationPreview(song: Partial<SongClassification>) {
  return [...new Set(classificationFields.flatMap(({ key }) => song[key] ?? []))]
}

