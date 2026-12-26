import { describe, expect, it } from 'vitest'
import { allowedModes, previewReadyToActivate, unresolvedDuplicates, upsertDecision } from './trelloPreview'
import type { TrelloPreview } from './api/trello'

const preview = {
  previewId: 'prev-1',
  mode: 'map',
  baseline: 'trello',
  mappingRevision: 2,
  creations: [],
  updates: [],
  duplicates: [{ trelloCardId: 'card-hymn', title: 'Hymn', localTaskIds: [9], autoLink: false }],
  exclusions: [],
  privacy: [],
  decisions: { baseline: 'trello', items: [] },
  fingerprint: 'abc',
  remoteCardIds: ['card-hymn'],
} satisfies TrelloPreview

describe('preview decisions', () => {
  it('never treats title matches as linked until an administrator chooses', () => {
    expect(allowedModes('import_only')).not.toContain('export')
    expect(unresolvedDuplicates(preview, [])).toHaveLength(1)
    expect(previewReadyToActivate(preview, [], true)).toBe(false)
    const linked = upsertDecision([], { trelloCardId: 'card-hymn', localTaskId: 9, action: 'link' })
    expect(unresolvedDuplicates(preview, linked)).toHaveLength(0)
    expect(previewReadyToActivate(preview, linked, true)).toBe(true)
  })
})
