import { describe, expect, it } from 'vitest'
import { payloadFromPeopleDrafts, setPersonMember, validatePeopleMappings } from './trelloPeople'

const people = [{ id: 5, name: 'Jo Smith' }, { id: 6, name: 'Sam Lee' }]
const members = [
  { id: 'mem-1', username: 'jo', fullName: 'Jo Smith' },
  { id: 'mem-2', username: 'sam', fullName: 'Sam Lee' },
]

describe('people mappings', () => {
  it('keeps unmapped people valid and rejects duplicate members', () => {
    const drafts = setPersonMember([], 5, 'mem-1')
    expect(payloadFromPeopleDrafts(drafts)).toEqual([{ personId: 5, trelloMemberId: 'mem-1' }])
    expect(validatePeopleMappings(drafts, people, members)).toBeNull()
    expect(validatePeopleMappings(setPersonMember(drafts, 6, 'mem-1'), people, members)).toBe(
      'Each person and Trello member can be mapped once',
    )
  })
})
