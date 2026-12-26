import type { TrelloMemberMapping, TrelloMemberOption, TrelloPersonOption } from '@/api/trello'

export type PeopleMappingDraft = {
  personId: number
  trelloMemberId: string
}

export function draftsFromMemberMappings(mappings: TrelloMemberMapping[]): PeopleMappingDraft[] {
  return mappings.map(item => ({ personId: item.personId, trelloMemberId: item.trelloMemberId }))
}

export function payloadFromPeopleDrafts(drafts: PeopleMappingDraft[]): TrelloMemberMapping[] {
  return drafts
    .filter(item => item.trelloMemberId)
    .map(item => ({ personId: item.personId, trelloMemberId: item.trelloMemberId }))
}

export function setPersonMember(drafts: PeopleMappingDraft[], personId: number, trelloMemberId: string): PeopleMappingDraft[] {
  const next = drafts.filter(item => item.personId !== personId)
  if (trelloMemberId) next.push({ personId, trelloMemberId })
  return next
}

export function validatePeopleMappings(
  drafts: PeopleMappingDraft[],
  people: TrelloPersonOption[],
  members: TrelloMemberOption[],
): string | null {
  const peopleIds = new Set(people.map(person => person.id))
  const memberIds = new Set(members.map(member => member.id))
  const seenPeople = new Set<number>()
  const seenMembers = new Set<string>()
  for (const item of payloadFromPeopleDrafts(drafts)) {
    if (!peopleIds.has(item.personId)) return 'Choose a person who belongs to this ministry'
    if (!memberIds.has(item.trelloMemberId)) return 'Choose a member of the mapped Trello board'
    if (seenPeople.has(item.personId) || seenMembers.has(item.trelloMemberId)) {
      return 'Each person and Trello member can be mapped once'
    }
    seenPeople.add(item.personId)
    seenMembers.add(item.trelloMemberId)
  }
  return null
}

export function memberLabel(member: TrelloMemberOption) {
  if (member.fullName && member.username) return `${member.fullName} (@${member.username})`
  return member.fullName || member.username || member.id
}
