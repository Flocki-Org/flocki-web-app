import type { Plan } from '@/api/events'

export type WorshipTeamPlan = Pick<Plan, 'status' | 'worshipTeamGroupId' | 'worshipTeamGroupName'
  | 'worshipTeamOptions' | 'rosteredWorshipTeam' | 'effectiveWorshipTeamGroupId' | 'effectiveWorshipTeamGroupName' | 'rosterCoverage'>

export function serviceWorshipTeam(plan: WorshipTeamPlan | null, selectedId: number | null) {
  if (plan?.rosterCoverage?.some(entry => entry.ministryKey === "worship")) return plan.rosteredWorshipTeam ?? null
  if (selectedId != null) {
    const option = plan?.worshipTeamOptions?.find(team => team.id === selectedId)
    return {
      id: selectedId,
      name: option?.name || (plan?.worshipTeamGroupId === selectedId ? plan.worshipTeamGroupName : null) || 'Current team',
    }
  }
  if (!plan) return null
  // A final plan with no stored team stays unchanged unless the editor explicitly
  // chooses a team. Clearing an existing choice resumes the roster on save.
  if (plan.status !== 'final' || plan.worshipTeamGroupId != null) return plan.rosteredWorshipTeam ?? null
  if (plan.effectiveWorshipTeamGroupId == null) return null
  return { id: plan.effectiveWorshipTeamGroupId, name: plan.effectiveWorshipTeamGroupName || 'Current team' }
}
