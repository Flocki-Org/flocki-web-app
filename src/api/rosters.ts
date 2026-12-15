import { axios } from '@/axios'
import type { Plan } from '@/api/events'

export interface DutyInput {
  label: string
  serviceSeriesId: number | null
  serviceOriginalDate: string | null
  dutyDate: string | null
  startTime: string | null
  personId: number | null
  groupId: number | null
  planItemKind: 'reading' | null
}
export interface Duty extends DutyInput {
  id: number
  departmentId: number
  revision: number
  state: 'draft' | 'published' | 'cancelled'
  response?: 'accepted' | 'declined' | 'withdrawn' | null
  responseSource?: 'automatic' | 'assignee' | null
  assigneeName: string
}
export interface DutyOption { id: number; name: string }
export interface RosterOption extends DutyOption { ministryType: string }
export interface RosterService {
  seriesId: number
  originalDate: string
  date: string
  time: string | null
  title: string
  status: string
}
export interface Roster {
  ministryName: string
  ministryType: string
  canEdit: boolean
  people: DutyOption[]
  teams: DutyOption[]
  services: RosterService[]
  slots: Duty[]
}
export interface PlanDuty {
  id: number
  label: string
  ministry: string
  personId: number | null
  personName: string
  planItemKind?: 'reading' | null
  response?: string | null
}
const base = (id: string | number) => '/ministry-rosters/' + encodeURIComponent(id)
const readingPath = (series: string, date: string, item: number, slot: number) =>
  '/ministry-rosters/service-reading/' + [series, date, item, slot].map(encodeURIComponent).join('/')

export const rostersApi = {
  readerOptions: (series: string, date: string, item: number, slot: number) =>
    axios.get<{ revision: number; people: DutyOption[] }>(readingPath(series, date, item, slot) + '/readers').then(r => r.data),
  replaceReader: (series: string, date: string, item: number, slot: number, revision: number, personId: number) =>
    axios.put<Plan>(readingPath(series, date, item, slot) + '/reader', { revision, personId }).then(r => r.data),

  list: () => axios.get<RosterOption[]>('/ministry-rosters').then(r => r.data),
  calendar: (start: string, end: string) =>
    axios.get<(Duty & { ministry: string })[]>('/ministry-rosters/calendar/duties', { params: { start, end } }).then(r => r.data),
  load: (id: string | number, start: string, end: string) =>
    axios.get<Roster>(base(id), { params: { start, end } }).then(r => r.data),
  quickReadings: (id: string | number, readings: { serviceSeriesId: number; serviceOriginalDate: string; personId: number }[]) =>
    axios.post<Duty[]>(base(id) + '/quick-readings', { readings }).then(r => r.data),
  create: (id: string | number, payload: DutyInput) => axios.post<Duty>(base(id) + '/assignments', payload).then(r => r.data),
  edit: (id: string | number, slot: Duty, payload: DutyInput) =>
    axios.put<Duty>(base(id) + '/assignments/' + slot.id, { ...payload, revision: slot.revision }).then(r => r.data),
  publish: (id: string | number, slots: Duty[]) =>
    axios.post<Duty[]>(base(id) + '/publish', { slots: slots.map(({ id, revision }) => ({ id, revision })) }).then(r => r.data),
  cancel: (id: string | number, slot: Duty) =>
    axios.post<Duty>(base(id) + '/assignments/' + slot.id + '/cancel', { id: slot.id, revision: slot.revision }).then(r => r.data),
}
