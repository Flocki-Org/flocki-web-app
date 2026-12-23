import { describe, expect, it } from 'vitest'
import { groupMinistryRosters, ministriesAttentionSummary, ministriesCoveredSummary, ministriesNeedAttention } from './serviceMinistryRosters'
import type { Plan } from '@/api/events'

const plan = {
  rosterCoverage: [
    { ministryId: 5, ministryKey: 'worship', name: 'Worship Team', state: 'rostered', requested: false, canRequest: false, canOpenRoster: true,
      duties: [
        { label: 'Guitar', names: ['John Smith'], needed: 1, assigned: 1, confirmed: 1, optional: 0, needsCover: false },
        { label: 'Piano', names: ['Sarah Jones'], needed: 1, assigned: 1, confirmed: 0, optional: 0, needsCover: false },
        { label: 'Drums', names: ['James Wilson'], needed: 1, assigned: 1, confirmed: 1, optional: 0, needsCover: false },
      ] },
    { ministryId: 6, ministryKey: 'preaching', name: 'Preaching', state: 'rostered', requested: false, canRequest: false, canOpenRoster: true,
      duties: [{ label: 'Preacher', names: ['David Brown'], needed: 1, assigned: 1, confirmed: 1, optional: 0, needsCover: false }] },
    { ministryId: 8, ministryKey: 'corporate-bible-reading', name: 'Bible Reading', state: 'unassigned', requested: false, canRequest: true, canOpenRoster: true, duties: [] },
  ],
  rosterDuties: [
    { id: 1, personId: 11, personName: 'John Smith', label: 'Guitar', ministry: 'Worship Team', response: 'accepted', responseExpected: true },
    { id: 2, personId: 12, personName: 'Sarah Jones', label: 'Piano', ministry: 'Worship Team', responseExpected: true },
    { id: 3, personId: 13, personName: 'James Wilson', label: 'Drums', ministry: 'Worship Team', response: 'accepted', responseExpected: true },
    { id: 4, personId: 14, personName: 'David Brown', label: 'Preacher', ministry: 'Preaching', response: 'accepted', responseExpected: true },
  ],
} as unknown as Plan

describe('Ministry roster grouping', () => {
  it('keeps staffing coverage separate from outstanding replies', () => {
    const groups = groupMinistryRosters(plan)
    const worship = groups.find(group => group.name === 'Worship Team')!
    expect(worship.coverageLabel).toBe('Fully covered')
    expect(worship.staffingSummary).toBe('3 assigned · 1 awaiting reply')
    expect(worship.needsAttention).toBe(true)
    expect(worship.people.map(person => person.name)).toEqual(['John Smith', 'Sarah Jones', 'James Wilson'])
    expect(ministriesCoveredSummary(groups)).toBe('2 of 3 ministries covered')
    expect(ministriesNeedAttention(groups)).toBe(true)
    expect(ministriesAttentionSummary(groups)).toBe('Worship Team · Bible Reading')
  })

  it('collapses a fully covered ministry once replies are in, and flags unassigned reading', () => {
    const confirmed = {
      ...plan,
      rosterDuties: plan.rosterDuties!.map(duty => ({ ...duty, response: 'accepted' })),
    } as Plan
    const groups = groupMinistryRosters(confirmed)
    expect(groups.find(group => group.name === 'Worship Team')?.needsAttention).toBe(false)
    expect(groups.find(group => group.name === 'Preaching')?.collapsedDetail).toBe('David Brown · Preacher')
    const reading = groups.find(group => group.name === 'Bible Reading')!
    expect(reading.coverageLabel).toBe('Unassigned')
    expect(reading.staffingSummary).toBe('No reader assigned')
    expect(reading.canRequest).toBe(true)
    expect(reading.needsAttention).toBe(true)
  })

  it('does not treat people without Flocki accounts as outstanding replies', () => {
    const optional = {
      rosterCoverage: [{ ministryId: 5, name: 'Worship Team', state: 'rostered', requested: false, canRequest: false, canOpenRoster: true,
        duties: [{ label: 'Piano', names: ['Alex'], needed: 1, assigned: 1, confirmed: 0, optional: 1, needsCover: false }] }],
      rosterDuties: [{ id: 9, personId: 2, personName: 'Alex', label: 'Piano', ministry: 'Worship Team', responseExpected: false }],
    } as unknown as Plan
    const group = groupMinistryRosters(optional)[0]
    expect(group.awaitingCount).toBe(0)
    expect(group.needsAttention).toBe(false)
    expect(group.coverageLabel).toBe('Fully covered')
    expect(ministriesNeedAttention([group])).toBe(false)
    expect(ministriesAttentionSummary([group])).toBe('')
  })
})
