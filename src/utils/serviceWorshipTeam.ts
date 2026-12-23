import type { Plan, WorshipTeamOption } from '@/api/events'
import { rostersApi, type Roster } from '@/api/rosters'

export type WorshipTeamPlan = Pick<Plan, 'rosteredWorshipTeam' | 'rosterCoverage' | 'occurrence'>

export function worshipRosterMinistry(plan: Pick<Plan, 'rosterCoverage'> | null) {
  const coverage = plan?.rosterCoverage ?? []
  return coverage.find(entry => entry.ministryKey === 'worship')
    ?? coverage.find(entry => /worship/i.test(entry.name))
    ?? null
}

export function teamFromWorshipRoster(roster: Roster, seriesId: number, originalDate: string): WorshipTeamOption | null {
  const lineup = roster.lineups?.find(row => row.series === seriesId && row.day === originalDate)
  const lineupTeamId = lineup?.liveTeam || null
  const slotTeamIds = [...new Set((roster.slots ?? [])
    .filter(slot => slot.state === 'published'
      && slot.serviceSeriesId === seriesId
      && slot.serviceOriginalDate === originalDate
      && slot.groupId
      && !['declined', 'withdrawn'].includes(slot.response ?? ''))
    .map(slot => slot.groupId!))]
  const teamId = lineupTeamId ?? (slotTeamIds.length === 1 ? slotTeamIds[0] : null)
  if (teamId == null) return null
  const team = roster.teams.find(option => option.id === teamId)
  return team ? { id: team.id, name: team.name } : { id: teamId, name: 'Current team' }
}

export async function resolveServiceWorshipTeam(plan: Plan | null): Promise<WorshipTeamOption | null> {
  if (!plan) return null
  if (plan.rosteredWorshipTeam) return plan.rosteredWorshipTeam
  const ministry = worshipRosterMinistry(plan)
  if (!ministry) return null
  try {
    const day = plan.occurrence.originalDate || plan.occurrence.date
    const roster = await rostersApi.load(ministry.ministryId, day, day)
    return teamFromWorshipRoster(roster, plan.occurrence.seriesId, day)
  } catch {
    return null
  }
}

export function serviceWorshipTeam(plan: WorshipTeamPlan | null, rostered: WorshipTeamOption | null = null) {
  return rostered ?? plan?.rosteredWorshipTeam ?? null
}
