import { axios } from '@/axios'
import type { Plan } from '@/api/events'

export type RosterAnswer = 'accepted' | 'tentative' | 'declined'
export interface Invitation {
  displayLocale?: string
  label: string
  note?: string | null
  ministry: string
  team: string | null
  service: string | null
  date: string
  time: string | null
}
export interface Delivery {
  responseExpected?: boolean | null
  delivery?: string | null
  unavailable?: boolean
}
export interface MyAssignment extends Invitation, Delivery {
  seriesId?: number
  originalDate?: string
  id: number
  revision: number
  response: RosterAnswer | null
}
export interface Absence {conflicts?:{label:string;date:string}[]; id:number; start:string; finish:string}
export interface AssignmentWindow {
  absences?: Absence[]
  linked: boolean
  start: string
  end: string
  assignments: MyAssignment[]
}

export interface DutyInput {
  label: string
  note?: string | null
  serviceSeriesId: number | null
  serviceOriginalDate: string | null
  dutyDate: string | null
  startTime: string | null
  personId: number | null
  groupId: number | null
  planItemKind: 'reading' | null
}
export interface Duty extends DutyInput, Delivery {
  id: number
  departmentId: number
  revision: number
  state: 'draft' | 'published' | 'cancelled'
  response?: RosterAnswer | 'withdrawn' | null
  teamReplies?: (Delivery & {personId?:number; name: string; response: RosterAnswer | null })[]
  replyHidden?: boolean
  responseSource?: 'automatic' | 'assignee' | null
  assigneeName: string
}
export interface DutyOption { id: number; name: string; members?:number[]; rosterable?: boolean; shared?:boolean }
export interface RosterOption extends DutyOption { ministryType: string }
export interface RosterService {
  notRequired?: boolean
  seriesId: number
  originalDate: string
  date: string
  time: string | null
  title: string
  status: string
}
export interface Roster {
  settings?: {revision:number; positions:{name:string;people:number[]}[]; templates:{team:number;seats:Seat[]}[]; duties:string[]}
  lineups?:TeamSheet[]
  ministryName: string
  ministryType: string
  canEdit: boolean
  people: DutyOption[]
  teams: DutyOption[]
  services: RosterService[]
  slots: Duty[]
}
export interface PlanDuty {
  note?: string | null
  responseExpected?: boolean | null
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
  addAbsence: (start:string,finish:string) => axios.post<Absence>('/ministry-rosters/mine/availability/add',{start,finish}).then(r=>r.data),
  removeAbsence: (id:number) => axios.delete('/ministry-rosters/mine/availability/'+id),
  mine: (offset: number) => axios.get<AssignmentWindow>('/ministry-rosters/mine', { params: { offset } }).then(r => r.data),
  answer: ({ id, revision, date, time }: MyAssignment, response: RosterAnswer) =>
    axios.post<{response: RosterAnswer}>('/ministry-rosters/mine/' + id, { revision, date, time, response }).then(r => r.data),
  preview: (token: string) =>
    axios.post<Invitation>('/ministry-rosters/invitation/preview', { token }).then(r => r.data),
  confirm: (token: string, { date, time }: Invitation, response: RosterAnswer) =>
    axios.post<{response: RosterAnswer}>('/ministry-rosters/invitation/reply', { token, date, time, response }).then(r => r.data),
  readerOptions: (series: string, date: string, item: number, slot: number) =>
    axios.get<{ revision: number; people: DutyOption[] }>(readingPath(series, date, item, slot) + '/readers').then(r => r.data),
  replaceReader: (series: string, date: string, item: number, slot: number, revision: number, personId: number) =>
    axios.put<Plan>(readingPath(series, date, item, slot) + '/reader', { revision, personId }).then(r => r.data),

  list: () => axios.get<RosterOption[]>('/ministry-rosters').then(r => r.data),
  calendar: (start: string, end: string) =>
    axios.get<(Duty & { ministry: string })[]>('/ministry-rosters/calendar/duties', { params: { start, end } }).then(r => r.data),
  load: (id: string | number, start: string, end: string) =>
    axios.get<Roster>(base(id), { params: { start, end } }).then(r => r.data),
  quickAssignments: (id: string | number, assignments: DutyInput[]) =>
    axios.post<Duty[]>(base(id) + '/quick-assignments', { assignments }).then(r => r.data),
  create: (id: string | number, payload: DutyInput) => axios.post<Duty>(base(id) + '/assignments', payload).then(r => r.data),
  edit: (id: string | number, slot: Duty, payload: DutyInput) =>
    axios.put<Duty>(base(id) + '/assignments/' + slot.id, { ...payload, revision: slot.revision }).then(r => r.data),
  review: (id: string | number, slots: Duty[]) =>
    axios.post<{id:number; absent:number[]; busy:number[]; empty:boolean}[]>(base(id) + '/assignments/review',
      {slots:slots.map(({id,revision}) => ({id,revision}))}).then(r=>r.data),
  participate: (id: string | number, service: RosterService) =>
    axios.put(base(id) + '/events/' + service.seriesId + '/' + service.originalDate + '/participation', {required:true}),
  publish: (id: string | number, slots: Duty[]) =>
    axios.post<Duty[]>(base(id) + '/publish', { slots: slots.map(({ id, revision }) => ({ id, revision })) }).then(r => r.data),
  cancel: (id: string | number, slot: Duty) =>
    axios.post<Duty>(base(id) + '/assignments/' + slot.id + '/cancel', { id: slot.id, revision: slot.revision }).then(r => r.data),
}

export interface Seat { position:string; personId:number|null }
export interface TeamSheet {
  slot?: number
  id:number; series:number; day:string; team:number; revision:number; draft:boolean; liveTeam:number
  seats:Seat[]; live:(Seat & Delivery & {assignment:number; response:RosterAnswer|"withdrawn"|null})[]
}
