import type { CoverageDuty, CoverageView, Plan, PlanItem } from '@/api/events'
import type { PlanDuty } from '@/api/rosters'

export type ReaderConflict = {
  item: PlanItem & { editorId?: number }
  match?: PlanDuty
  assigned: string
}

export type MinistryRosterPerson = {
  key: string
  dutyId?: number
  name: string
  duty: string
  note?: string | null
  personId: number | null
  response?: string | null
  responseExpected?: boolean | null
  linked: boolean
  linkedEditorId?: number
  needsCover: boolean
  unassigned: boolean
}

export type MinistryRosterGroup = {
  key: string
  ministryId: number | null
  ministryKey?: string | null
  name: string
  coverage?: CoverageView
  people: MinistryRosterPerson[]
  assignedCount: number
  awaitingCount: number
  coverageLabel: string
  coverageTone: 'ok' | 'warn' | 'muted'
  staffingSummary: string
  collapsedDetail: string
  needsAttention: boolean
  canRequest: boolean
  requested: boolean
  canOpenRoster: boolean
  hasReaderConflict: boolean
}

const sameMinistry = (left: string, right: string) => left.trim().toLowerCase() === right.trim().toLowerCase()

export function awaitingReply(duty: Pick<PlanDuty, 'personId' | 'response' | 'responseExpected'>) {
  return Boolean(duty.personId && duty.responseExpected === true && !duty.response)
}

export function declinedOrWithdrawn(duty: Pick<PlanDuty, 'response'>) {
  return duty.response === 'declined' || duty.response === 'withdrawn'
}

export function coverageLabel(entry?: CoverageView) {
  if (!entry) return ''
  if (entry.requested) return 'Coverage requested'
  return {
    rostered: 'Fully covered',
    unassigned: 'Unassigned',
    cover: 'Needs cover',
    not_required: 'Not required',
  }[entry.state]
}

function coverageTone(entry?: CoverageView): MinistryRosterGroup['coverageTone'] {
  if (!entry || entry.state === 'not_required') return 'muted'
  if (entry.state === 'rostered' && !entry.requested) return 'ok'
  return 'warn'
}

function unassignedLabel(group: { ministryKey?: string | null; name: string }) {
  return group.ministryKey === 'corporate-bible-reading' || /bible reading/i.test(group.name)
    ? 'No reader assigned'
    : 'No one assigned'
}

function linkedItem(items: Array<PlanItem & { editorId?: number }>, duty: PlanDuty) {
  return items.find(item => item.rosterAssignmentId === duty.id && item.personId === duty.personId)
}

function peopleFromDuties(
  duties: PlanDuty[],
  items: Array<PlanItem & { editorId?: number }>,
): MinistryRosterPerson[] {
  return duties.map(duty => {
    const linked = linkedItem(items, duty)
    const assigned = Boolean(duty.personId || duty.personName?.trim())
    return {
      key: 'duty-' + duty.id,
      dutyId: duty.id,
      name: assigned ? duty.personName : 'Unassigned',
      duty: duty.label,
      note: duty.note,
      personId: duty.personId,
      response: duty.response,
      responseExpected: duty.responseExpected,
      linked: Boolean(linked),
      linkedEditorId: linked?.editorId,
      needsCover: declinedOrWithdrawn(duty) || !assigned,
      unassigned: !assigned,
    }
  })
}

function peopleFromCoverage(duties: CoverageDuty[], existing: MinistryRosterPerson[]): MinistryRosterPerson[] {
  const extras: MinistryRosterPerson[] = []
  for (const duty of duties) {
    const matched = existing.filter(person => person.duty === duty.label && !person.unassigned)
    if (matched.length) continue
    if (duty.names.length) {
      duty.names.forEach((name, index) => extras.push({
        key: `coverage-${duty.label}-${index}`,
        name,
        duty: duty.label,
        personId: null,
        linked: false,
        needsCover: duty.needsCover,
        unassigned: false,
      }))
    } else {
      extras.push({
        key: `coverage-${duty.label}-unfilled`,
        name: 'Unfilled',
        duty: duty.label,
        personId: null,
        linked: false,
        needsCover: true,
        unassigned: true,
      })
    }
  }
  return extras
}

function assignedCount(coverage: CoverageView | undefined, people: MinistryRosterPerson[]) {
  if (coverage?.duties.length) return coverage.duties.reduce((sum, duty) => sum + duty.assigned, 0)
  return people.filter(person => !person.unassigned).length
}

function awaitingCount(coverage: CoverageView | undefined, duties: PlanDuty[], people: MinistryRosterPerson[]) {
  if (duties.length) return duties.filter(awaitingReply).length
  if (coverage?.duties.length) {
    return coverage.duties.reduce((sum, duty) => sum + Math.max(0, duty.needed - duty.confirmed - duty.optional), 0)
  }
  return people.filter(person => person.personId && person.responseExpected === true && !person.response).length
}

function staffingSummary(group: {
  ministryKey?: string | null
  name: string
  assignedCount: number
  awaitingCount: number
  coverage?: CoverageView
  people: MinistryRosterPerson[]
}) {
  if (group.coverage?.state === 'not_required') return 'Not needed for this service'
  if (!group.assignedCount) return unassignedLabel(group)
  const assigned = `${group.assignedCount} assigned`
  return group.awaitingCount ? `${assigned} · ${group.awaitingCount} awaiting reply` : assigned
}

function collapsedDetail(people: MinistryRosterPerson[]) {
  const assigned = people.filter(person => !person.unassigned)
  if (assigned.length === 1) return `${assigned[0].name} · ${assigned[0].duty}`
  return ''
}

function needsAttention(group: {
  coverage?: CoverageView
  people: MinistryRosterPerson[]
  duties: PlanDuty[]
  hasReaderConflict: boolean
}) {
  if (group.hasReaderConflict) return true
  if (group.coverage?.requested) return true
  if (group.coverage && (group.coverage.state === 'unassigned' || group.coverage.state === 'cover')) return true
  if (group.coverage?.duties.some(duty => duty.needsCover)) return true
  if (group.people.some(person => person.unassigned || person.needsCover)) return true
  if (group.duties.some(duty => declinedOrWithdrawn(duty) || awaitingReply(duty))) return true
  return false
}

function buildGroup(input: {
  key: string
  ministryId: number | null
  ministryKey?: string | null
  name: string
  coverage?: CoverageView
  duties: PlanDuty[]
  items: Array<PlanItem & { editorId?: number }>
  hasReaderConflict: boolean
}): MinistryRosterGroup {
  const fromDuties = peopleFromDuties(input.duties, input.items)
  const people = [...fromDuties, ...peopleFromCoverage(input.coverage?.duties ?? [], fromDuties)]
  if (!people.length && input.coverage && input.coverage.state !== 'not_required' && input.coverage.state !== 'rostered') {
    people.push({
      key: input.key + '-unassigned',
      name: unassignedLabel(input),
      duty: '',
      personId: null,
      linked: false,
      needsCover: true,
      unassigned: true,
    })
  }
  const assigned = assignedCount(input.coverage, people)
  const awaiting = awaitingCount(input.coverage, input.duties, people)
  const tone = coverageTone(input.coverage)
  return {
    key: input.key,
    ministryId: input.ministryId,
    ministryKey: input.ministryKey,
    name: input.name,
    coverage: input.coverage,
    people,
    assignedCount: assigned,
    awaitingCount: awaiting,
    coverageLabel: coverageLabel(input.coverage) || (assigned ? 'Fully covered' : 'Unassigned'),
    coverageTone: tone === 'muted' && !input.coverage ? (assigned ? 'ok' : 'warn') : tone,
    staffingSummary: staffingSummary({
      ministryKey: input.ministryKey, name: input.name, assignedCount: assigned, awaitingCount: awaiting,
      coverage: input.coverage, people,
    }),
    collapsedDetail: collapsedDetail(people),
    needsAttention: needsAttention({ coverage: input.coverage, people, duties: input.duties, hasReaderConflict: input.hasReaderConflict }),
    canRequest: Boolean(input.coverage?.canRequest && !input.coverage.requested),
    requested: Boolean(input.coverage?.requested),
    canOpenRoster: Boolean(input.coverage?.canOpenRoster && input.ministryId),
    hasReaderConflict: input.hasReaderConflict,
  }
}

export function groupMinistryRosters(
  plan: Pick<Plan, 'rosterCoverage' | 'rosterDuties'>,
  items: Array<PlanItem & { editorId?: number }> = [],
  conflicts: ReaderConflict[] = [],
): MinistryRosterGroup[] {
  const duties = plan.rosterDuties ?? []
  const coverage = plan.rosterCoverage ?? []
  const used = new Set<number>()
  const readingConflict = conflicts.length > 0
  const groups = coverage.map(entry => {
    const matched = duties.filter(duty => sameMinistry(duty.ministry, entry.name))
    matched.forEach(duty => used.add(duty.id))
    const hasReaderConflict = readingConflict && (
      entry.ministryKey === 'corporate-bible-reading' || matched.some(duty => duty.planItemKind === 'reading')
    )
    return buildGroup({
      key: 'ministry-' + entry.ministryId,
      ministryId: entry.ministryId,
      ministryKey: entry.ministryKey,
      name: entry.name,
      coverage: entry,
      duties: matched,
      items,
      hasReaderConflict,
    })
  })
  const leftovers = duties.filter(duty => !used.has(duty.id))
  const extraNames = [...new Set(leftovers.map(duty => duty.ministry))]
  extraNames.forEach(name => {
    const matched = leftovers.filter(duty => duty.ministry === name)
    groups.push(buildGroup({
      key: 'duty-ministry-' + name,
      ministryId: null,
      name,
      duties: matched,
      items,
      hasReaderConflict: readingConflict && matched.some(duty => duty.planItemKind === 'reading'),
    }))
  })
  if (!groups.length && readingConflict) {
    groups.push(buildGroup({
      key: 'reader-conflicts',
      ministryId: null,
      ministryKey: 'corporate-bible-reading',
      name: 'Bible Reading',
      duties: [],
      items,
      hasReaderConflict: true,
    }))
  }
  return groups
}

export function ministriesCoveredSummary(groups: MinistryRosterGroup[]) {
  const scheduled = groups.filter(group => group.coverage?.state !== 'not_required')
  if (!scheduled.length) return ''
  const covered = scheduled.filter(group =>
    group.coverage ? group.coverage.state === 'rostered' : group.assignedCount > 0 && !group.people.some(person => person.unassigned),
  ).length
  return `${covered} of ${scheduled.length} ${scheduled.length === 1 ? 'ministry' : 'ministries'} covered`
}

export function ministriesNeedAttention(groups: MinistryRosterGroup[]) {
  return groups.some(group => group.needsAttention)
}

export function ministriesAttentionSummary(groups: MinistryRosterGroup[]) {
  return groups.filter(group => group.needsAttention).map(group => group.name).join(' · ')
}
