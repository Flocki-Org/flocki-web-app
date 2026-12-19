import { axios } from '@/axios'

export type RosterKind = 'serviceLeaders' | 'worship'
export interface RosterPerson { id: number; name: string }
export interface Roster { groupId: number | null; groupName: string | null; members: RosterPerson[] }
interface GroupOption { id: number; name: string }
const paths = { serviceLeaders: '/services/service-leaders', worship: '/worship/group' } as const

export const ministryRosters = {
  read: (kind: RosterKind) => axios.get<Roster>(paths[kind]).then(response => response.data),
  configure: (kind: RosterKind, choice: { groupId: number } | { groupName: string }) =>
    axios.put<Roster>(paths[kind], choice).then(response => response.data),
  groups: async () => {
    const options: GroupOption[] = []
    for (let page = 1; ; page++) {
      const { data } = await axios.get<{ items: GroupOption[]; pages: number }>('/groups', { params: { status: 'active', page, page_size: 100 } })
      options.push(...data.items)
      if (page >= (data.pages || 1)) return options
    }
  },
  add: (groupId: number, personId: number) => axios.post(`/groups/${groupId}/members`, { personId, roleName: 'Member' }),
  remove: (groupId: number, personId: number) => axios.delete(`/groups/${groupId}/members/${personId}`),
  assign: (seriesId: string, date: string, personId: number | null, slotId?: number | null, revision?: number | null) =>
    axios.put<RosterPerson | null>(`/events/occurrences/${seriesId}/${date}/service-leader`, { personId, slotId, revision }).then(response => response.data),
}

export function rosterError(error: unknown, fallback: string) {
  const detail = (error as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  return typeof detail === 'string' ? detail : fallback
}
