import { describe, expect, it, vi } from 'vitest'
import { currentAssignmentResponse, serviceItemAssignee, type Plan, type PlanItem } from '@/api/events'
import type { Roster } from '@/api/rosters'
import { resolveServiceWorshipTeam, serviceWorshipTeam, teamFromWorshipRoster, worshipRosterMinistry } from './serviceWorshipTeam'

const { load } = vi.hoisted(() => ({ load: vi.fn() }))
vi.mock('@/api/rosters', () => ({ rostersApi: { load } }))

const morning = { id: 5, name: 'Morning Worship' }
const evening = { id: 7, name: 'Evening Worship' }

const roster: Roster = {
  ministryName: 'Worship Team', ministryType: 'worship', canEdit: true, people: [],
  teams: [morning, evening],
  services: [{ seriesId: 1, originalDate: '2026-12-27', date: '2026-12-27', time: '09:00:00', title: 'Sunday', status: 'scheduled' }],
  slots: [],
  lineups: [{
    id: 4, series: 1, day: '2026-12-27', team: 5, revision: 1, draft: false, liveTeam: 5,
    seats: [], live: [],
  }],
}

describe('service worship team', () => {
  it('uses the rostered team from the plan when the API returns one', () => {
    expect(serviceWorshipTeam({ rosteredWorshipTeam: morning } as WorshipTeamPlan, null)).toEqual(morning)
    expect(serviceWorshipTeam({ rosteredWorshipTeam: null } as WorshipTeamPlan, evening)).toEqual(evening)
    expect(serviceWorshipTeam(null)).toBeNull()
  })

  it('finds a custom worship ministry from coverage when the built-in worship key is absent', () => {
    const plan = {
      rosterCoverage: [
        { ministryId: 1, ministryKey: 'custom:fof', name: 'Fundamentals of the Faith', state: 'rostered', requested: false, duties: [], canRequest: false, canOpenRoster: true },
        { ministryId: 2, ministryKey: 'custom:worship', name: 'Worship Team', state: 'cover', requested: false, duties: [], canRequest: true, canOpenRoster: true },
      ],
    } as Plan
    expect(worshipRosterMinistry(plan)?.ministryId).toBe(2)
  })

  it('reads the live lineup team, then a unique published group slot', () => {
    expect(teamFromWorshipRoster(roster, 1, '2026-12-27')).toEqual(morning)
    expect(teamFromWorshipRoster({
      ...roster, lineups: [],
      slots: [{
        id: 9, departmentId: 2, revision: 1, state: 'published', assigneeName: evening.name, label: 'Team',
        serviceSeriesId: 1, serviceOriginalDate: '2026-12-27', dutyDate: null, startTime: null,
        personId: null, groupId: evening.id, planItemKind: null,
      }],
    }, 1, '2026-12-27')).toEqual(evening)
    expect(teamFromWorshipRoster({ ...roster, lineups: [], slots: [] }, 1, '2026-12-27')).toBeNull()
  })

  it('loads the worship roster when the plan does not include rosteredWorshipTeam', async () => {
    load.mockResolvedValue(roster)
    const plan = {
      rosteredWorshipTeam: null,
      occurrence: { seriesId: 1, originalDate: '2026-12-27', date: '2026-12-27' },
      rosterCoverage: [{ ministryId: 2, ministryKey: 'custom:worship', name: 'Worship Team', state: 'cover', requested: false, duties: [], canRequest: true, canOpenRoster: true }],
    } as unknown as Plan
    await expect(resolveServiceWorshipTeam(plan)).resolves.toEqual(morning)
    expect(load).toHaveBeenCalledWith(2, '2026-12-27', '2026-12-27')
  })

  it('uses the effective team for song inheritance and responses but never overrides an individual song assignment', () => {
    const song: PlanItem = { itemType: 'song', title: 'Example song', personId: null, personName: null, durationMinutes: 3, notes: null, scriptureReference: null, songId: 1, songKey: 'G' }
    const inherited = serviceItemAssignee(song, morning.id)
    expect(inherited?.groupId).toBe(morning.id)
    expect(serviceItemAssignee({ ...song, assignedGroupId: 24 }, morning.id)?.groupId).toBe(24)
    expect(serviceItemAssignee({ ...song, skipWorshipTeamDefault: true }, morning.id)).toBeNull()
    expect(serviceItemAssignee({ ...song, itemType: 'prayer' }, morning.id)).toBeNull()

    const response = { status: 'confirmed' as const, note: null, assignee: inherited! }
    expect(currentAssignmentResponse({ ...song, assignmentResponse: response }, morning.id)).toEqual(response)
    expect(currentAssignmentResponse({ ...song, assignmentResponse: response }, evening.id)).toBeNull()
  })
})

type WorshipTeamPlan = Parameters<typeof serviceWorshipTeam>[0]
