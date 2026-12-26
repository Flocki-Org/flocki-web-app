import { describe, expect, it } from 'vitest'
import {
  applyNameSuggestion,
  draftsFromSaved,
  payloadFromDrafts,
  setDraftColumn,
  setDraftDefault,
  setDraftOutbound,
  validateColumnMappings,
  type ColumnMappingDraft,
  type LocalColumnOption,
  type TrelloListOption,
} from './trelloMapping'

const lists: TrelloListOption[] = [
  { id: 'list-ideas', name: 'Ideas', closed: false },
  { id: 'list-ready', name: 'Ready', closed: false },
  { id: 'list-doing', name: 'Doing', closed: false },
  { id: 'list-review', name: 'Review', closed: false },
  { id: 'list-done', name: 'Done', closed: false },
  { id: 'list-old', name: 'Archive', closed: true },
]
const columns: LocalColumnOption[] = [
  { id: 1, name: 'To Do', marksCompleted: false },
  { id: 2, name: 'In Progress', marksCompleted: false },
  { id: 3, name: 'Done', marksCompleted: true },
]

function manyToOne(): ColumnMappingDraft[] {
  return [
    { trelloListId: 'list-ideas', localColumnId: 1, inboundEnabled: true, outboundEnabled: false, defaultOutbound: false },
    { trelloListId: 'list-ready', localColumnId: 1, inboundEnabled: true, outboundEnabled: true, defaultOutbound: true },
    { trelloListId: 'list-doing', localColumnId: 2, inboundEnabled: true, outboundEnabled: true, defaultOutbound: true },
    { trelloListId: 'list-review', localColumnId: 2, inboundEnabled: true, outboundEnabled: false, defaultOutbound: false },
    { trelloListId: 'list-done', localColumnId: 3, inboundEnabled: true, outboundEnabled: true, defaultOutbound: true },
    { trelloListId: 'list-old', localColumnId: null, inboundEnabled: true, outboundEnabled: false, defaultOutbound: false },
  ]
}

describe('validateColumnMappings', () => {
  it('accepts many-to-one inbound mappings, one default outbound, and unmapped lists', () => {
    expect(validateColumnMappings('bidirectional', manyToOne(), lists, columns)).toBeNull()
    expect(payloadFromDrafts(manyToOne())).toHaveLength(5)
  })

  it('rejects two inbound destinations for one Trello list and a missing outbound default', () => {
    const duplicate = manyToOne()
    duplicate[1] = { ...duplicate[1]!, localColumnId: 2 }
    expect(validateColumnMappings('bidirectional', [
      { trelloListId: 'list-ready', localColumnId: 1, inboundEnabled: true, outboundEnabled: false, defaultOutbound: false },
      { trelloListId: 'list-ready', localColumnId: 3, inboundEnabled: true, outboundEnabled: false, defaultOutbound: false },
    ], lists, columns)).toBe('Each Trello list can map inbound to only one column')

    const missingDefault = manyToOne().map(item => item.trelloListId === 'list-ready' ? { ...item, defaultOutbound: false } : item)
    expect(validateColumnMappings('bidirectional', missingDefault, lists, columns)).toBe('Each outbound column needs exactly one default list')
  })

  it('keeps name matches as suggestions until they are applied', () => {
    const drafts = draftsFromSaved(lists, [], 'bidirectional')
    expect(payloadFromDrafts(drafts)).toEqual([])
    const suggested = applyNameSuggestion(drafts, { localColumnId: 3, trelloListId: 'list-done' }, 'bidirectional')
    expect(suggested.find(item => item.trelloListId === 'list-done')?.localColumnId).toBe(3)
    expect(payloadFromDrafts(drafts)).toEqual([])
  })

  it('requires a completed-column default for outbound directions and blocks closed outbound lists', () => {
    expect(validateColumnMappings('export_only', [
      { trelloListId: 'list-ready', localColumnId: 1, inboundEnabled: false, outboundEnabled: true, defaultOutbound: true },
    ], lists, columns)).toBe('Map a default outbound list for a completed column')
    expect(validateColumnMappings('bidirectional', [
      { trelloListId: 'list-old', localColumnId: 3, inboundEnabled: false, outboundEnabled: true, defaultOutbound: true },
    ], lists, columns)).toBe('Choose an open Trello list for outbound writes')
    expect(validateColumnMappings('import_only', [
      { trelloListId: 'list-ready', localColumnId: 1, inboundEnabled: true, outboundEnabled: true, defaultOutbound: true },
    ], lists, columns)).toBe('Import-only mappings cannot write to Trello')
  })
})

describe('draft helpers', () => {
  it('sets the first outbound list as the default and moves the default when asked', () => {
    let drafts = draftsFromSaved(lists, [], 'bidirectional')
    drafts = setDraftColumn(drafts, 'list-ready', 1, 'bidirectional')
    drafts = setDraftColumn(drafts, 'list-ideas', 1, 'bidirectional')
    drafts = setDraftOutbound(drafts, 'list-ready', true)
    expect(drafts.find(item => item.trelloListId === 'list-ready')?.defaultOutbound).toBe(true)
    drafts = setDraftOutbound(drafts, 'list-ideas', true)
    expect(drafts.find(item => item.trelloListId === 'list-ideas')?.defaultOutbound).toBe(false)
    drafts = setDraftDefault(drafts, 'list-ideas')
    expect(drafts.find(item => item.trelloListId === 'list-ideas')?.defaultOutbound).toBe(true)
    expect(drafts.find(item => item.trelloListId === 'list-ready')?.defaultOutbound).toBe(false)
  })
})
