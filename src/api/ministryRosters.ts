import { axios } from '@/axios'

export interface RosterPerson { id: number; name: string }

export const ministryRosters = {
  read: () => axios.get<{ members: RosterPerson[] }>('/services/service-leaders').then(response => response.data),
  assign: (seriesId: string, date: string, personId: number | null, slotId?: number | null, revision?: number | null) =>
    axios.put<RosterPerson | null>(`/events/occurrences/${seriesId}/${date}/service-leader`, { personId, slotId, revision }).then(response => response.data),
}

export function rosterError(error: unknown, fallback: string) {
  const detail = (error as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  return typeof detail === 'string' ? detail : fallback
}
